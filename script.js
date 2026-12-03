const canvas = document.querySelector("#game-canvas");

if (!canvas) {
  throw new Error("The game canvas could not be found.");
}

const context = canvas.getContext("2d");

if (!context) {
  throw new Error("A 2D canvas context is not available in this browser.");
}

const gameStatus = document.querySelector("#game-status");

if (!gameStatus) {
  throw new Error("The game status element could not be found.");
}

const tutorialMessage = document.querySelector("#tutorial-message");
const tutorialLabel = document.querySelector("#tutorial-label");

if (!tutorialMessage || !tutorialLabel) {
  throw new Error("The tutorial content could not be found.");
}

const tutorialPanel = document.querySelector("#tutorial-panel");
const trainingEndPanel = document.querySelector("#training-end-panel");
const trainingEndTitle = document.querySelector("#training-end-title");
const trainingEndSummary = document.querySelector("#training-end-summary");
const replayButton = document.querySelector("#replay-button");
const continueButton = document.querySelector("#continue-button");
const touchControls = document.querySelector("#touch-controls");

if (
  !tutorialPanel ||
  !trainingEndPanel ||
  !trainingEndTitle ||
  !trainingEndSummary ||
  !replayButton ||
  !continueButton ||
  !touchControls
) {
  throw new Error("The training completion controls could not be found.");
}

const INITIAL_TUTORIAL_MESSAGE =
  "Move lanes with Left/Right arrows or A/D. Jump with Space or Up arrow. Your first gap is coming.";
const TRAINING_SUMMARY =
  "Move lanes with Left/Right or A/D. Jump with Space or Up just before a gap reaches you. A successful jump earns +100 points.";
const LEVEL2_INTRO_MESSAGE =
  "Level 2 - Challenge: Move with Left/Right or A/D. Jump with Space or Up Arrow just before a gap, and change lanes when a blocker warning flashes.";

const gameState = {
  level: 1,
  levelMode: "training",
  tutorial: {
    step: "controls",
    controlsUsed: false,
    firstGapPrompted: false,
    firstGapResolved: false,
    completed: false,
  },
  roadOffset: 0,
  gaps: [],
  blockers: [],
  scorePopups: [],
  gapSpawnTimer: 0,
  gapSpawnCount: 0,
  blockerSpawnTimer: 0,
  blockerSpawnCount: 0,
  level2TimeRemaining: 0,
  isGameOver: false,
  isVictory: false,
  gameOverReason: "",
  isTrainingComplete: false,
  distanceMeters: 0,
  jumpBonus: 0,
  score: 0,
};

const GAME_CONFIG = {
  jumpBufferSeconds: 0.16,
  landingRecoverySeconds: 0.12,
  gapSpeedPerSecond: 0.14,
  gapSpawnIntervalSeconds: 6.25,
  firstGapPromptLeadSeconds: 1.5,
  gapRemovalDepth: 1.08,
  gapLength: 0.065,
  distanceMetersPerSecond: 15,
  successfulGapJumpBonus: 100,
  scorePopupSeconds: 0.9,
};

const LEVEL2_CONFIG = {
  countdownSeconds: 30,
  gapSpeedPerSecond: 0.15,
  gapSpawnIntervalSeconds: 7,
  blockerSpeedPerSecond: 0.16,
  blockerSpawnIntervalSeconds: 6.5,
  blockerPassClearanceDepth: 0.16,
  blockerWarningLeadSeconds: 1.75,
  firstBlockerDepth: 0.15,
};

const GAP_LANE_ORDER = [1, 0, 2];
const BLOCKER_LANE_ORDER = [0, 2, 1];

const player = {
  position: { x: 0, y: 0 },
  targetPosition: { x: 0, y: 0 },
  dimensions: { width: 0, height: 0 },
  lane: 1,
  movementState: "running",
  isAirborne: false,
  jumpHeight: 0,
  verticalVelocity: 0,
  jumpBufferRemaining: 0,
  landingRecoveryRemaining: 0,
  runTime: 0,
  takeoffSquash: 0,
  landingSquash: 0,
};

let viewWidth = 0;
let viewHeight = 0;
let previousFrameTime = 0;

function getLaneCenterX(lane, depth) {
  const roadHalfWidth = viewWidth * (0.12 + depth * 0.35);
  return viewWidth / 2 + (lane - 1) * (roadHalfWidth * 2 / 3);
}

function resizeCanvas() {
  const bounds = canvas.getBoundingClientRect();
  const pixelRatio = window.devicePixelRatio || 1;
  const previousViewHeight = viewHeight;

  if (bounds.width === 0 || bounds.height === 0) {
    return;
  }

  viewWidth = bounds.width;
  viewHeight = bounds.height;
  canvas.width = Math.round(viewWidth * pixelRatio);
  canvas.height = Math.round(viewHeight * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  resizePlayer(previousViewHeight);
  for (const blocker of gameState.blockers) {
    updateBlockerProjection(blocker);
  }
}

function resizePlayer(previousViewHeight) {
  if (previousViewHeight > 0 && player.isAirborne) {
    const heightScale = viewHeight / previousViewHeight;
    player.jumpHeight *= heightScale;
    player.verticalVelocity *= heightScale;
  }

  player.dimensions.height = Math.min(viewHeight * 0.22, viewWidth * 0.12);
  player.dimensions.width = player.dimensions.height * 0.84;
  player.position.y = viewHeight * 0.88;

  const horizon = viewHeight * 0.55;
  const depth = (player.position.y - horizon) / (viewHeight - horizon);
  player.targetPosition.x = getLaneCenterX(player.lane, depth);
  player.position.x = player.targetPosition.x;
  player.movementState = "running";
}

function update(deltaTime) {
  if (gameState.isGameOver || gameState.isVictory || gameState.isTrainingComplete) {
    return;
  }

  gameState.roadOffset = (gameState.roadOffset + deltaTime * 90) % 30;

  updatePlayer(deltaTime);
  updateGaps(deltaTime);

  if (!gameState.isGameOver && !gameState.isTrainingComplete) {
    if (gameState.level === 2) {
      updateBlockers(deltaTime);
    }

    if (!gameState.isGameOver && !gameState.isTrainingComplete) {
      updateScorePopups(deltaTime);
      gameState.distanceMeters += deltaTime * GAME_CONFIG.distanceMetersPerSecond;
      updateScore();
      updateLevelTimer(deltaTime);
    }
  }
}

function updateLevelTimer(deltaTime) {
  if (gameState.level !== 2 || gameState.isGameOver || gameState.isVictory) {
    return;
  }

  gameState.level2TimeRemaining = Math.max(
    0,
    gameState.level2TimeRemaining - deltaTime,
  );
  if (gameState.level2TimeRemaining === 0) {
    winLevel2();
  }
}

function updateScore() {
  gameState.score = Math.floor(gameState.distanceMeters) + gameState.jumpBonus;
}

function createGap(lane) {
  return {
    lane,
    depth: 0.02,
    length: GAME_CONFIG.gapLength,
    collisionResolved: false,
    bonusAwarded: false,
    outcome: null,
  };
}

function spawnGap() {
  const lane = GAP_LANE_ORDER[gameState.gapSpawnCount % GAP_LANE_ORDER.length];
  const gap = createGap(lane);
  gap.isTutorialGap = gameState.level === 1 && gameState.gapSpawnCount === 0;
  gameState.gapSpawnCount += 1;
  gameState.gaps.push(gap);
}

function createBlocker(lane, spawnId) {
  return {
    id: spawnId,
    lane,
    depth: spawnId === 0 ? LEVEL2_CONFIG.firstBlockerDepth : 0.02,
    position: { x: 0, y: 0 },
    dimensions: { width: 0, height: 0 },
    movementState: "approaching",
    collisionResolved: false,
    outcome: null,
    warningActive: false,
  };
}

function spawnBlocker() {
  if (gameState.level !== 2) {
    return;
  }

  const spawnId = gameState.blockerSpawnCount;
  const lane = BLOCKER_LANE_ORDER[spawnId % BLOCKER_LANE_ORDER.length];
  const blocker = createBlocker(lane, spawnId);
  gameState.blockerSpawnCount += 1;
  gameState.blockers.push(blocker);
  updateBlockerProjection(blocker);
}

function updateBlockers(deltaTime) {
  if (gameState.level !== 2) {
    return;
  }

  const blockerSpeed = LEVEL2_CONFIG.blockerSpeedPerSecond;
  const playerDepth = getPlayerTrackDepth();
  const blockerRemovalDepth =
    playerDepth + LEVEL2_CONFIG.blockerPassClearanceDepth;

  for (const blocker of gameState.blockers) {
    const previousDepth = blocker.depth;
    blocker.depth += blockerSpeed * deltaTime;
    if (
      !blocker.collisionResolved &&
      previousDepth < playerDepth &&
      blocker.depth >= playerDepth
    ) {
      resolveBlockerCrossing(blocker, playerDepth);
    }

    blocker.movementState = blocker.depth > playerDepth ? "passed" : "approaching";
    const distanceToPlayer = playerDepth - blocker.depth;
    blocker.warningActive =
      !blocker.collisionResolved &&
      blocker.movementState === "approaching" &&
      distanceToPlayer > 0 &&
      distanceToPlayer <= blockerSpeed * LEVEL2_CONFIG.blockerWarningLeadSeconds;
    updateBlockerProjection(blocker);

    if (gameState.isGameOver) {
      break;
    }
  }

  if (!gameState.isGameOver) {
    gameState.blockerSpawnTimer += deltaTime;
    while (gameState.blockerSpawnTimer >= LEVEL2_CONFIG.blockerSpawnIntervalSeconds) {
      gameState.blockerSpawnTimer -= LEVEL2_CONFIG.blockerSpawnIntervalSeconds;
      spawnBlocker();
    }
  }

  gameState.blockers = gameState.blockers.filter(
    (blocker) => blocker.depth <= blockerRemovalDepth,
  );
}

function updateBlockerProjection(blocker) {
  const laneBounds = getLaneBounds(blocker.lane, blocker.depth);
  const horizon = viewHeight * 0.55;

  blocker.position.x = (laneBounds.left + laneBounds.right) / 2;
  blocker.position.y = horizon + blocker.depth * (viewHeight - horizon);
  blocker.dimensions.width = (laneBounds.right - laneBounds.left) * 0.72;
  blocker.dimensions.height = blocker.dimensions.width * 0.36;
}

function resolveBlockerCrossing(blocker, playerDepth) {
  if (
    gameState.level !== 2 ||
    gameState.isGameOver ||
    blocker.collisionResolved
  ) {
    return;
  }

  blocker.collisionResolved = true;
  if (playerOverlapsLane(blocker.lane, playerDepth)) {
    blocker.outcome = "hit";
    failGame("You hit a moving blocker.");
    return;
  }

  blocker.outcome = "avoided";
}

function updateGaps(deltaTime) {
  const playerDepth = getPlayerTrackDepth();
  const gapSpeed = gameState.level === 2
    ? LEVEL2_CONFIG.gapSpeedPerSecond
    : GAME_CONFIG.gapSpeedPerSecond;
  const gapSpawnInterval = gameState.level === 2
    ? LEVEL2_CONFIG.gapSpawnIntervalSeconds
    : GAME_CONFIG.gapSpawnIntervalSeconds;

  for (const gap of gameState.gaps) {
    const previousCenterDepth = getGapCenterDepth(gap);
    gap.depth += gapSpeed * deltaTime;
    const currentCenterDepth = getGapCenterDepth(gap);

    updateFirstGapTutorial(gap, currentCenterDepth, playerDepth);

    if (
      !gap.collisionResolved &&
      previousCenterDepth < playerDepth &&
      currentCenterDepth >= playerDepth
    ) {
      resolveGapCrossing(gap, playerDepth);
    }

    if (gameState.isGameOver || gameState.isTrainingComplete) {
      break;
    }
  }

  if (!gameState.isGameOver && !gameState.isTrainingComplete) {
    gameState.gapSpawnTimer += deltaTime;
    while (gameState.gapSpawnTimer >= gapSpawnInterval) {
      gameState.gapSpawnTimer -= gapSpawnInterval;
      spawnGap();
    }

    gameState.gaps = gameState.gaps.filter(
      (gap) => gap.depth <= GAME_CONFIG.gapRemovalDepth,
    );
  }
}

function getPlayerTrackDepth() {
  const horizon = viewHeight * 0.55;
  return (player.position.y - horizon) / (viewHeight - horizon);
}

function getGapFarDepth(gap, nearDepth = gap.depth) {
  return Math.max(0, nearDepth - gap.length * (0.45 + nearDepth));
}

function getGapCenterDepth(gap) {
  return (gap.depth + getGapFarDepth(gap)) / 2;
}

function updateFirstGapTutorial(gap, centerDepth, playerDepth) {
  if (
    gameState.level !== 1 ||
    !gap.isTutorialGap ||
    gameState.tutorial.firstGapPrompted ||
    gameState.tutorial.firstGapResolved
  ) {
    return;
  }

  const promptDepth =
    playerDepth - GAME_CONFIG.gapSpeedPerSecond * GAME_CONFIG.firstGapPromptLeadSeconds;
  if (centerDepth < promptDepth) {
    return;
  }

  gameState.tutorial.firstGapPrompted = true;
  gameState.tutorial.step = "first-gap";
  tutorialMessage.textContent =
    "First gap ahead! Press Space or Up arrow just before it reaches your runner.";
}

function resolveGapCrossing(gap, playerDepth) {
  if (gap.collisionResolved) {
    return;
  }

  gap.collisionResolved = true;

  if (!playerOverlapsGapLane(gap, playerDepth)) {
    gap.outcome = "avoided";
    completeFirstGapTutorial(gap, gap.outcome);
    return;
  }

  if (player.isAirborne) {
    gap.outcome = "cleared";
    awardGapBonus(gap);
    completeFirstGapTutorial(gap, gap.outcome);
    return;
  }

  gap.outcome = "failed";
  completeFirstGapTutorial(gap, gap.outcome);
  failGame();
}

function completeFirstGapTutorial(gap, outcome) {
  if (
    gameState.level !== 1 ||
    !gap.isTutorialGap ||
    gameState.tutorial.firstGapResolved
  ) {
    return;
  }

  gameState.tutorial.firstGapResolved = true;
  gameState.tutorial.completed = outcome !== "failed";
  gameState.tutorial.step = gameState.tutorial.completed ? "complete" : "failed";

  if (outcome === "cleared") {
    tutorialMessage.textContent =
      "Nice jump! Your first gap is behind you. Keep moving lanes and time jumps just before gaps reach you.";
  } else if (outcome === "avoided") {
    tutorialMessage.textContent =
      "Your first gap passed safely. You can change lanes to avoid gaps, or jump just before one reaches you.";
  } else {
    tutorialMessage.textContent =
      "That gap caught you. Press Space or Up arrow just before it reaches you to jump over it.";
  }

  gameState.isTrainingComplete = gameState.tutorial.completed;
  if (gameState.tutorial.completed) {
    showTrainingEndPanel(true);
  }
}

function showTrainingEndPanel(completed, failureSummary) {
  tutorialPanel.hidden = true;
  touchControls.hidden = true;
  trainingEndPanel.hidden = false;
  trainingEndTitle.textContent = completed ? "Training complete!" : "Run over";
  trainingEndSummary.textContent = completed
    ? TRAINING_SUMMARY
    : failureSummary ||
      "The gap caught you. Change lanes to avoid it, or jump just before it reaches you. Replay Level 1 to try again.";
  continueButton.hidden = !completed || gameState.level !== 1;
  replayButton.textContent = gameState.level === 2 ? "Replay Level 2" : "Replay Level 1";
  replayButton.focus();
}

function recordTutorialInput() {
  gameState.tutorial.controlsUsed = true;

  if (gameState.tutorial.step !== "controls") {
    return;
  }

  gameState.tutorial.step = "watching-gap";
  tutorialMessage.textContent =
    "Good start! Keep moving between lanes. When the first gap gets close, jump just before it reaches you.";
}

function awardGapBonus(gap) {
  if (gap.bonusAwarded) {
    return;
  }

  gap.bonusAwarded = true;
  gameState.jumpBonus += GAME_CONFIG.successfulGapJumpBonus;
  updateScore();

  gameState.scorePopups.push({
    value: GAME_CONFIG.successfulGapJumpBonus,
    xRatio: player.position.x / viewWidth,
    yRatio: Math.max(
      (player.position.y - player.jumpHeight - player.dimensions.height * 0.9) /
        viewHeight,
      0.6,
    ),
    remaining: GAME_CONFIG.scorePopupSeconds,
  });
}

function updateScorePopups(deltaTime) {
  for (const popup of gameState.scorePopups) {
    popup.remaining -= deltaTime;
  }

  gameState.scorePopups = gameState.scorePopups.filter(
    (popup) => popup.remaining > 0,
  );
}

function failGame(reason = "You fell into a track gap.") {
  if (gameState.isGameOver || gameState.isVictory) {
    return;
  }

  gameState.isGameOver = true;
  gameState.gameOverReason = reason;
  gameState.scorePopups = [];
  const replayLabel = gameState.level === 2 ? "Replay Level 2" : "Replay Level 1";
  gameStatus.textContent =
    `Game over: ${reason} Use ${replayLabel} to try again.`;
  showTrainingEndPanel(
    false,
    `${reason} ${replayLabel} to try again.`,
  );
}

function winLevel2() {
  if (gameState.level !== 2 || gameState.isGameOver || gameState.isVictory) {
    return;
  }

  gameState.isVictory = true;
  gameState.scorePopups = [];
  tutorialPanel.hidden = true;
  touchControls.hidden = true;
  trainingEndPanel.hidden = false;
  trainingEndTitle.textContent = "Challenge Complete!";
  trainingEndSummary.textContent =
    `Final score: ${gameState.score}. Distance: ${Math.floor(gameState.distanceMeters)} m.`;
  continueButton.hidden = true;
  replayButton.textContent = "Replay Level 2";
  gameStatus.textContent =
    `Challenge complete! Final score ${gameState.score}, distance ${Math.floor(gameState.distanceMeters)} meters.`;
  replayButton.focus();
}

function replayGame() {
  if (gameState.level === 2) {
    startLevel(2, "challenge", LEVEL2_INTRO_MESSAGE);
    return;
  }

  gameState.gameOverReason = "";
  startLevel(1, "training", INITIAL_TUTORIAL_MESSAGE);
}

function continueToLevel2() {
  if (gameState.level !== 1 || !gameState.tutorial.completed) {
    return;
  }

  startLevel(2, "challenge", LEVEL2_INTRO_MESSAGE);
}

function startLevel(level, levelMode, introMessage) {
  Object.assign(gameState, {
    level,
    levelMode,
    roadOffset: 0,
    gaps: [],
    blockers: [],
    scorePopups: [],
    gapSpawnTimer: 0,
    gapSpawnCount: 0,
    blockerSpawnTimer: 0,
    blockerSpawnCount: 0,
    level2TimeRemaining: level === 2 ? LEVEL2_CONFIG.countdownSeconds : 0,
    isGameOver: false,
    isVictory: false,
    gameOverReason: "",
    isTrainingComplete: false,
    distanceMeters: 0,
    jumpBonus: 0,
    score: 0,
  });
  Object.assign(gameState.tutorial, {
    step: level === 1 ? "controls" : "level-intro",
    controlsUsed: false,
    firstGapPrompted: false,
    firstGapResolved: false,
    completed: false,
  });

  player.lane = 1;
  player.movementState = "running";
  player.isAirborne = false;
  player.jumpHeight = 0;
  player.verticalVelocity = 0;
  player.jumpBufferRemaining = 0;
  player.landingRecoveryRemaining = 0;
  player.runTime = 0;
  player.takeoffSquash = 0;
  player.landingSquash = 0;

  resizePlayer(viewHeight);
  previousFrameTime = 0;
  gameStatus.textContent = "";
  tutorialMessage.textContent = introMessage;
  tutorialLabel.textContent = level === 1 ? "Training tip" : "Level 2 challenge";
  tutorialPanel.setAttribute(
    "aria-label",
    level === 1 ? "Level 1 training tutorial" : "Level 2 challenge introduction",
  );
  touchControls.hidden = false;
  trainingEndPanel.hidden = true;
  tutorialPanel.hidden = false;
  replayButton.textContent = level === 2 ? "Replay Level 2" : "Replay Level 1";
  continueButton.hidden = true;
  spawnGap();
  if (level === 2) {
    spawnBlocker();
  }
  canvas.focus();
}

function updatePlayer(deltaTime) {
  player.takeoffSquash = Math.max(0, player.takeoffSquash - deltaTime / 0.14);
  player.landingSquash = Math.max(0, player.landingSquash - deltaTime / 0.18);

  if (player.isAirborne) {
    player.jumpBufferRemaining = Math.max(0, player.jumpBufferRemaining - deltaTime);
  }
  player.landingRecoveryRemaining = Math.max(
    0,
    player.landingRecoveryRemaining - deltaTime,
  );

  if (!player.isAirborne) {
    player.runTime += deltaTime;
  }

  const distanceToTarget = player.targetPosition.x - player.position.x;
  if (Math.abs(distanceToTarget) < 0.5) {
    player.position.x = player.targetPosition.x;
    player.movementState = "running";
  } else {
    player.position.x += distanceToTarget * (1 - Math.exp(-14 * deltaTime));
    player.movementState = "changing-lanes";
  }

  if (player.isAirborne && deltaTime > 0) {
    const gravity = viewHeight * 6;
    const nextJumpHeight =
      player.jumpHeight +
      player.verticalVelocity * deltaTime -
      0.5 * gravity * deltaTime * deltaTime;

    if (nextJumpHeight <= 0) {
      const timeToGround =
        (player.verticalVelocity +
          Math.sqrt(player.verticalVelocity ** 2 + 2 * gravity * player.jumpHeight)) /
        gravity;
      player.jumpHeight = 0;
      player.verticalVelocity = 0;
      player.isAirborne = false;
      player.landingRecoveryRemaining = GAME_CONFIG.landingRecoverySeconds;
      player.landingSquash = Math.max(0, 1 - (deltaTime - timeToGround) / 0.18);
    } else {
      player.jumpHeight = nextJumpHeight;
      player.verticalVelocity -= gravity * deltaTime;
    }
  }

  startJumpFromBuffer();
}

function movePlayer(direction) {
  const nextLane = Math.max(0, Math.min(2, player.lane + direction));
  if (nextLane === player.lane) {
    return;
  }

  player.lane = nextLane;
  const horizon = viewHeight * 0.55;
  const depth = (player.position.y - horizon) / (viewHeight - horizon);
  player.targetPosition.x = getLaneCenterX(player.lane, depth);
  player.movementState = "changing-lanes";
}

function startJumpFromBuffer() {
  if (
    player.isAirborne ||
    player.landingRecoveryRemaining > 0 ||
    player.jumpBufferRemaining <= 0
  ) {
    return;
  }

  player.jumpBufferRemaining = 0;
  player.isAirborne = true;
  player.verticalVelocity = viewHeight * 1.8;
  player.takeoffSquash = 1;
}

function requestJump() {
  player.jumpBufferRemaining = GAME_CONFIG.jumpBufferSeconds;
  startJumpFromBuffer();
}

function handleKeyDown(event) {
  const key = event.key.toLowerCase();
  const isTouchControlTarget =
    event.target instanceof Element && touchControls.contains(event.target);
  const isReplayButtonActivation =
    (event.target === replayButton || event.target === continueButton) &&
    (key === " " || key === "enter");
  const isJumpKey = key === " " || key === "arrowup";
  const isLaneKey = key === "arrowleft" || key === "arrowright" || key === "a" || key === "d";

  if (isReplayButtonActivation || (isTouchControlTarget && key === " ")) {
    return;
  }

  if (!isJumpKey && !isLaneKey) {
    return;
  }

  event.preventDefault();
  if (
    event.repeat ||
    gameState.isGameOver ||
    gameState.isVictory ||
    gameState.isTrainingComplete
  ) {
    return;
  }

  recordTutorialInput();

  if (isJumpKey) {
    requestJump();
    return;
  }

  let direction = 0;

  if (key === "arrowleft" || key === "a") {
    direction = -1;
  } else if (key === "arrowright" || key === "d") {
    direction = 1;
  } else {
    return;
  }

  movePlayer(direction);
}

function activateTouchControl(control) {
  if (gameState.isGameOver || gameState.isVictory || gameState.isTrainingComplete) {
    return;
  }

  recordTutorialInput();
  if (control === "left") {
    movePlayer(-1);
  } else if (control === "right") {
    movePlayer(1);
  } else if (control === "jump") {
    requestJump();
  }
}

function handleTouchControlPointerDown(event) {
  if (event.button !== 0) {
    return;
  }

  event.preventDefault();
  activateTouchControl(event.currentTarget.dataset.control);
}

function handleTouchControlClick(event) {
  if (event.detail !== 0) {
    return;
  }

  activateTouchControl(event.currentTarget.dataset.control);
}

function drawSkyAndGround(horizon) {
  const sky = context.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#173347");
  sky.addColorStop(1, "#93c8b3");
  context.fillStyle = sky;
  context.fillRect(0, 0, viewWidth, horizon);

  const sunX = viewWidth * 0.78;
  const sunY = horizon * 0.38;
  context.fillStyle = "rgba(255, 232, 173, 0.85)";
  context.beginPath();
  context.arc(sunX, sunY, Math.min(viewWidth, viewHeight) * 0.045, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#557d70";
  context.beginPath();
  context.moveTo(0, horizon);
  context.lineTo(0, horizon * 0.76);
  context.quadraticCurveTo(viewWidth * 0.16, horizon * 0.54, viewWidth * 0.34, horizon * 0.86);
  context.quadraticCurveTo(viewWidth * 0.52, horizon * 1.08, viewWidth * 0.7, horizon * 0.78);
  context.quadraticCurveTo(viewWidth * 0.88, horizon * 0.54, viewWidth, horizon * 0.8);
  context.lineTo(viewWidth, horizon);
  context.closePath();
  context.fill();

  context.fillStyle = "#477a57";
  context.fillRect(0, horizon, viewWidth, viewHeight - horizon);
}

function getRoadEdge(side, depth, horizon) {
  const halfWidth = viewWidth * (0.12 + depth * 0.35);
  return viewWidth / 2 + side * halfWidth;
}

function getLaneBounds(lane, depth) {
  const halfRoadWidth = viewWidth * (0.12 + depth * 0.35);
  const laneWidth = (halfRoadWidth * 2) / 3;
  const left = viewWidth / 2 - halfRoadWidth + lane * laneWidth;

  return { left, right: left + laneWidth };
}

function playerOverlapsGapLane(gap, depth) {
  return playerOverlapsLane(gap.lane, depth);
}

function playerOverlapsLane(lane, depth) {
  const laneBounds = getLaneBounds(lane, depth);
  const playerLeft = player.position.x - player.dimensions.width / 2;
  const playerRight = player.position.x + player.dimensions.width / 2;

  return playerRight > laneBounds.left && playerLeft < laneBounds.right;
}

function drawGroundDetails(horizon) {
  context.fillStyle = "rgba(205, 226, 164, 0.62)";

  for (let index = 0; index < 24; index += 1) {
    const side = index % 2 === 0 ? -1 : 1;
    const depth = 0.24 + (index % 12) * 0.065;
    const x = viewWidth * (0.04 + (index % 7) * 0.025);
    const mirroredX = side < 0 ? x : viewWidth - x;
    const y = horizon + depth * (viewHeight - horizon);

    context.beginPath();
    context.ellipse(mirroredX, y, 2 + depth * 3, 1 + depth * 2, 0, 0, Math.PI * 2);
    context.fill();
  }
}

function drawTrack(horizon) {
  const road = context.createLinearGradient(0, horizon, 0, viewHeight);
  road.addColorStop(0, "#454f56");
  road.addColorStop(1, "#252d35");

  context.fillStyle = road;
  context.beginPath();
  context.moveTo(getRoadEdge(-1, 0, horizon), horizon);
  context.lineTo(getRoadEdge(1, 0, horizon), horizon);
  context.lineTo(getRoadEdge(1, 1, horizon), viewHeight);
  context.lineTo(getRoadEdge(-1, 1, horizon), viewHeight);
  context.closePath();
  context.fill();

  context.lineWidth = 2;
  context.strokeStyle = "rgba(238, 244, 224, 0.7)";
  for (const side of [-1, 1]) {
    context.beginPath();
    context.moveTo(getRoadEdge(side, 0, horizon), horizon);
    context.lineTo(getRoadEdge(side, 1, horizon), viewHeight);
    context.stroke();
  }

  drawCurbs(horizon);
  drawLaneLines(horizon);
  drawGaps(horizon);
  drawBlockers();
}

function drawCurbs(horizon) {
  const segmentCount = 24;

  for (const side of [-1, 1]) {
    for (let index = 0; index < segmentCount; index += 1) {
      const startDepth = index / segmentCount;
      const endDepth = (index + 1) / segmentCount;
      const outerOffsetStart = 3 + startDepth * 13;
      const outerOffsetEnd = 3 + endDepth * 13;
      const color = index % 2 === 0 ? "#f2eee0" : "#df695e";

      context.fillStyle = color;
      context.beginPath();
      context.moveTo(getRoadEdge(side, startDepth, horizon), horizon + startDepth * (viewHeight - horizon));
      context.lineTo(getRoadEdge(side, endDepth, horizon), horizon + endDepth * (viewHeight - horizon));
      context.lineTo(
        getRoadEdge(side, endDepth, horizon) + side * outerOffsetEnd,
        horizon + endDepth * (viewHeight - horizon),
      );
      context.lineTo(
        getRoadEdge(side, startDepth, horizon) + side * outerOffsetStart,
        horizon + startDepth * (viewHeight - horizon),
      );
      context.closePath();
      context.fill();
    }
  }
}

function drawLaneLines(horizon) {
  context.strokeStyle = "rgba(243, 240, 218, 0.72)";
  context.lineWidth = 2;
  context.setLineDash([14, 16]);
  context.lineDashOffset = -gameState.roadOffset;

  for (const lanePosition of [-1 / 3, 1 / 3]) {
    const topX = viewWidth / 2 + lanePosition * viewWidth * 0.12;
    const bottomX = viewWidth / 2 + lanePosition * viewWidth * 0.47;
    context.beginPath();
    context.moveTo(topX, horizon);
    context.lineTo(bottomX, viewHeight);
    context.stroke();
  }

  context.setLineDash([]);
  context.lineDashOffset = 0;
}

function drawGaps(horizon) {
  for (const gap of gameState.gaps) {
    const nearDepth = gap.depth;
    const farDepth = getGapFarDepth(gap, nearDepth);
    const nearY = horizon + nearDepth * (viewHeight - horizon);
    const farY = horizon + farDepth * (viewHeight - horizon);
    const nearBounds = getLaneBounds(gap.lane, nearDepth);
    const farBounds = getLaneBounds(gap.lane, farDepth);

    const gapFill = context.createLinearGradient(0, farY, 0, nearY);
    gapFill.addColorStop(0, "#111820");
    gapFill.addColorStop(0.55, "#080d12");
    gapFill.addColorStop(1, "#171b1e");

    context.fillStyle = gapFill;
    context.beginPath();
    context.moveTo(farBounds.left, farY);
    context.lineTo(farBounds.right, farY);
    context.lineTo(nearBounds.right, nearY);
    context.lineTo(nearBounds.left, nearY);
    context.closePath();
    context.fill();

    context.lineWidth = Math.max(1, gap.depth * 2);
    context.strokeStyle = "rgba(8, 12, 16, 0.95)";
    context.stroke();

    context.strokeStyle = "rgba(230, 198, 139, 0.85)";
    context.beginPath();
    context.moveTo(farBounds.left, farY);
    context.lineTo(farBounds.right, farY);
    context.stroke();

    context.strokeStyle = "rgba(125, 137, 139, 0.6)";
    context.beginPath();
    context.moveTo(nearBounds.left, nearY);
    context.lineTo(nearBounds.right, nearY);
    context.stroke();
  }
}

function drawBlockers() {
  if (gameState.level !== 2) {
    return;
  }

  for (const blocker of gameState.blockers) {
    const { x, y } = blocker.position;
    const { width, height } = blocker.dimensions;
    const left = x - width / 2;
    const top = y - height;
    const cornerRadius = Math.max(1, height * 0.12);

    context.save();
    context.fillStyle = "rgba(8, 15, 19, 0.42)";
    context.beginPath();
    context.ellipse(x, y, width * 0.54, height * 0.15, 0, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = "#522d28";
    context.beginPath();
    context.roundRect(left, top, width, height, cornerRadius);
    context.fill();

    const body = context.createLinearGradient(0, top, 0, y);
    body.addColorStop(0, "#ffad5c");
    body.addColorStop(0.55, "#e65e3e");
    body.addColorStop(1, "#b73835");
    context.fillStyle = body;
    context.beginPath();
    context.roundRect(
      left + width * 0.04,
      top + height * 0.08,
      width * 0.92,
      height * 0.82,
      cornerRadius * 0.8,
    );
    context.fill();

    context.save();
    context.beginPath();
    context.roundRect(
      left + width * 0.04,
      top + height * 0.08,
      width * 0.92,
      height * 0.82,
      cornerRadius * 0.8,
    );
    context.clip();
    context.fillStyle = "#ffe08a";
    const stripeWidth = Math.max(1, width * 0.1);
    for (let stripeX = left - height; stripeX < left + width; stripeX += stripeWidth * 2) {
      context.beginPath();
      context.moveTo(stripeX, y);
      context.lineTo(stripeX + height * 0.55, top);
      context.lineTo(stripeX + height * 0.55 + stripeWidth, top);
      context.lineTo(stripeX + stripeWidth, y);
      context.closePath();
      context.fill();
    }
    context.restore();

    context.strokeStyle = "rgba(35, 29, 27, 0.92)";
    context.lineWidth = Math.max(1, width * 0.025);
    context.beginPath();
    context.roundRect(left, top, width, height, cornerRadius);
    context.stroke();
    if (blocker.warningActive) {
      drawBlockerWarning(blocker);
    }
    context.restore();
  }
}

function drawBlockerWarning(blocker) {
  const { x, y } = blocker.position;
  const { width, height } = blocker.dimensions;
  const markerSize = Math.max(14, Math.min(22, width * 0.34));
  const direction = blocker.lane === 2 ? -1 : 1;
  const markerX = x + direction * (width / 2 + markerSize * 0.35);
  const markerY = Math.min(
    y + height * 0.55,
    viewHeight - markerSize * 0.58 - 2,
  );
  const pulse = 0.82 + Math.sin(gameState.roadOffset * 0.1) * 0.18;

  context.save();
  context.globalAlpha = pulse;
  context.shadowColor = "rgba(255, 93, 54, 0.8)";
  context.shadowBlur = markerSize * 0.3;
  context.fillStyle = "#e84836";
  context.strokeStyle = "#fff0bc";
  context.lineWidth = Math.max(1, markerSize * 0.08);
  context.beginPath();
  context.roundRect(
    markerX - markerSize / 2,
    markerY - markerSize / 2,
    markerSize,
    markerSize,
    markerSize * 0.28,
  );
  context.fill();
  context.stroke();

  context.shadowBlur = 0;
  context.fillStyle = "#fff7e2";
  context.font = `800 ${Math.max(9, markerSize * 0.68)}px "Segoe UI", Arial, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("!", markerX, markerY);
  context.restore();
}

function drawPlayer(currentPlayer) {
  const jumpProgress = Math.min(currentPlayer.jumpHeight / (viewHeight * 0.27), 1);
  const squash = Math.max(currentPlayer.takeoffSquash, currentPlayer.landingSquash);
  const scaleX =
    (currentPlayer.dimensions.width / 84) * (1 + squash * 0.08 - jumpProgress * 0.03);
  const scaleY =
    (currentPlayer.dimensions.height / 100) * (1 - squash * 0.13 + jumpProgress * 0.08);
  const runCycle = Math.sin(currentPlayer.runTime * 13);
  const leftLeg = currentPlayer.isAirborne
    ? { kneeX: -19, kneeY: -18, footX: -13, footY: -12 }
    : {
        kneeX: -20 - runCycle * 4,
        kneeY: -14 - Math.max(0, runCycle) * 3,
        footX: -29 - runCycle * 8,
        footY: -5 - Math.max(0, runCycle) * 6,
      };
  const rightLeg = currentPlayer.isAirborne
    ? { kneeX: 20, kneeY: -17, footX: 28, footY: -24 }
    : {
        kneeX: 20 + runCycle * 4,
        kneeY: -14 - Math.max(0, -runCycle) * 3,
        footX: 29 + runCycle * 8,
        footY: -5 - Math.max(0, -runCycle) * 6,
      };
  const leftArm = currentPlayer.isAirborne
    ? { elbowX: -24, elbowY: -70, handX: -29, handY: -78 }
    : { elbowX: -22 - runCycle * 4, elbowY: -45, handX: -17 - runCycle * 6, handY: -34 };
  const rightArm = currentPlayer.isAirborne
    ? { elbowX: 24, elbowY: -70, handX: 29, handY: -78 }
    : { elbowX: 22 + runCycle * 4, elbowY: -46, handX: 17 + runCycle * 6, handY: -37 };

  context.save();
  context.translate(currentPlayer.position.x, currentPlayer.position.y);
  context.scale(scaleX, scaleY);
  context.lineCap = "round";
  context.lineJoin = "round";

  context.fillStyle = `rgba(12, 24, 28, ${0.35 - jumpProgress * 0.18})`;
  context.beginPath();
  context.ellipse(0, 3, 26 * (1 - jumpProgress * 0.22), 7 * (1 - jumpProgress * 0.4), 0, 0, Math.PI * 2);
  context.fill();

  context.restore();

  context.save();
  context.translate(currentPlayer.position.x, currentPlayer.position.y - currentPlayer.jumpHeight);
  context.scale(scaleX, scaleY);
  context.lineCap = "round";
  context.lineJoin = "round";

  context.strokeStyle = "#183146";
  context.lineWidth = 9;
  context.beginPath();
  context.moveTo(-7, -31);
  context.lineTo(leftLeg.kneeX, leftLeg.kneeY);
  context.lineTo(leftLeg.footX, leftLeg.footY);
  context.moveTo(7, -31);
  context.lineTo(rightLeg.kneeX, rightLeg.kneeY);
  context.lineTo(rightLeg.footX, rightLeg.footY);
  context.stroke();

  context.fillStyle = "#f3f0e3";
  context.beginPath();
  context.ellipse(leftLeg.footX - 1, leftLeg.footY + 1, 12, 5, -0.12, 0, Math.PI * 2);
  context.ellipse(rightLeg.footX + 1, rightLeg.footY + 1, 12, 5, 0.12, 0, Math.PI * 2);
  context.fill();

  context.strokeStyle = "#f2b77f";
  context.lineWidth = 7;
  context.beginPath();
  context.moveTo(-10, -57);
  context.lineTo(leftArm.elbowX, leftArm.elbowY);
  context.lineTo(leftArm.handX, leftArm.handY);
  context.moveTo(10, -57);
  context.lineTo(rightArm.elbowX, rightArm.elbowY);
  context.lineTo(rightArm.handX, rightArm.handY);
  context.stroke();

  const shirt = context.createLinearGradient(-18, -62, 18, -31);
  shirt.addColorStop(0, "#57cdb0");
  shirt.addColorStop(1, "#238f83");
  context.fillStyle = shirt;
  context.beginPath();
  context.roundRect(-16, -62, 32, 34, 9);
  context.fill();

  context.fillStyle = "#f3bb84";
  context.beginPath();
  context.arc(0, -77, 12, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#173347";
  context.beginPath();
  context.arc(0, -80, 12, Math.PI, Math.PI * 2);
  context.lineTo(12, -75);
  context.lineTo(-12, -75);
  context.closePath();
  context.fill();

  context.fillStyle = "#f6f1dc";
  context.fillRect(-10, -76, 20, 3);

  context.fillStyle = "#16334a";
  context.beginPath();
  context.roundRect(-13, -31, 26, 13, 4);
  context.fill();

  context.fillStyle = "#f6c991";
  context.beginPath();
  context.arc(4, -78, 1.5, 0, Math.PI * 2);
  context.fill();

  context.restore();
}

function render() {
  const horizon = viewHeight * 0.55;

  context.clearRect(0, 0, viewWidth, viewHeight);
  drawSkyAndGround(horizon);
  drawGroundDetails(horizon);
  drawTrack(horizon);
  drawPlayer(player);
  drawScorePopups();

  if (gameState.isGameOver) {
    drawGameOver();
  }

  drawHud();
}

function drawHud() {
  const margin = Math.min(16, viewWidth * 0.04);
  const cardGap = 8;
  const cardWidth = Math.min(210, (viewWidth - margin * 2 - cardGap) / 2);
  const cardHeight = 72;
  const cardY = 12;
  const isLevel2 = gameState.level === 2;
  const distanceText = `${Math.floor(gameState.distanceMeters).toString().padStart(3, "0")} m`;

  drawHudCard(
    margin,
    cardY,
    cardWidth,
    cardHeight,
    isLevel2 ? "TIME LEFT" : "DISTANCE",
    isLevel2 ? formatCountdown(gameState.level2TimeRemaining) : distanceText,
    isLevel2 ? `DISTANCE ${distanceText}` : "SURVIVED",
  );
  drawHudCard(
    viewWidth - margin - cardWidth,
    cardY,
    cardWidth,
    cardHeight,
    "SCORE",
    gameState.score.toString().padStart(4, "0"),
    `GAP BONUS +${gameState.jumpBonus}`,
  );
  drawLevelIndicator();
}

function formatCountdown(secondsRemaining) {
  const totalSeconds = Math.ceil(secondsRemaining);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

function drawLevelIndicator() {
  const compactLayout = viewWidth < 480;
  const text = `LEVEL ${gameState.level} - ${gameState.levelMode.toUpperCase()}`;
  const fontSize = compactLayout ? 10 : 11;

  context.save();
  context.font = `700 ${fontSize}px "Segoe UI", Arial, sans-serif`;
  const badgeWidth = context.measureText(text).width + 22;
  const badgeHeight = 26;
  const badgeX = (viewWidth - badgeWidth) / 2;
  const badgeY = compactLayout ? 92 : 12;

  context.fillStyle = "rgba(12, 25, 34, 0.84)";
  context.beginPath();
  context.roundRect(badgeX, badgeY, badgeWidth, badgeHeight, 12);
  context.fill();
  context.strokeStyle = "rgba(234, 244, 238, 0.18)";
  context.lineWidth = 1;
  context.stroke();

  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#70e1c0";
  context.fillText(text, viewWidth / 2, badgeY + badgeHeight / 2);
  context.restore();
}

function drawScorePopups() {
  for (const popup of gameState.scorePopups) {
    const progress = 1 - popup.remaining / GAME_CONFIG.scorePopupSeconds;
    const alpha = Math.min(1, popup.remaining / 0.25);
    const x = popup.xRatio * viewWidth;
    const y = (popup.yRatio - progress * 0.06) * viewHeight;
    const fontSize = Math.min(24, Math.max(15, viewWidth * 0.06));
    const text = `+${popup.value}`;

    context.save();
    context.textAlign = "center";
    context.font = `800 ${fontSize}px "Segoe UI", Arial, sans-serif`;
    context.lineWidth = 3;
    context.strokeStyle = `rgba(7, 18, 23, ${alpha * 0.85})`;
    context.shadowColor = `rgba(0, 0, 0, ${alpha * 0.55})`;
    context.shadowBlur = 7;
    context.strokeText(text, x, y);
    context.fillStyle = `rgba(112, 225, 192, ${alpha})`;
    context.fillText(text, x, y);
    context.restore();
  }
}

function drawHudCard(x, y, width, height, label, value, detail) {
  const padding = Math.min(12, width * 0.08);
  const textWidth = width - padding * 2;

  context.save();
  context.fillStyle = "rgba(12, 25, 34, 0.84)";
  context.beginPath();
  context.roundRect(x, y, width, height, 12);
  context.fill();

  context.strokeStyle = "rgba(234, 244, 238, 0.18)";
  context.lineWidth = 1;
  context.stroke();

  context.textAlign = "left";
  context.fillStyle = "#b7c5d1";
  setFittedFont(label, 700, Math.min(11, width * 0.09), textWidth);
  context.fillText(label, x + padding, y + 18);

  context.fillStyle = "#f4f7fb";
  setFittedFont(value, 700, Math.min(22, width * 0.17), textWidth);
  context.fillText(value, x + padding, y + 43);

  context.fillStyle = "#70e1c0";
  setFittedFont(detail, 600, Math.min(10, width * 0.08), textWidth);
  context.fillText(detail, x + padding, y + 62);
  context.restore();
}

function setFittedFont(text, weight, preferredSize, maxWidth) {
  const fontFamily = '"Segoe UI", Arial, sans-serif';
  context.font = `${weight} ${preferredSize}px ${fontFamily}`;
  const textWidth = context.measureText(text).width;
  const fontSize = textWidth > maxWidth
    ? Math.max(8, preferredSize * maxWidth / textWidth)
    : preferredSize;

  context.font = `${weight} ${fontSize}px ${fontFamily}`;
}

function drawGameOver() {
  const panelWidth = Math.min(viewWidth - 32, 420);
  const compactLayout = viewHeight < 260;
  const panelHeight = compactLayout ? Math.min(68, viewHeight * 0.42) : 142;
  const panelX = (viewWidth - panelWidth) / 2;
  const panelY = compactLayout
    ? viewHeight - panelHeight - 8
    : (viewHeight - panelHeight) / 2;

  context.save();
  context.fillStyle = "rgba(5, 12, 17, 0.68)";
  context.fillRect(0, 0, viewWidth, viewHeight);

  context.fillStyle = "rgba(20, 34, 43, 0.96)";
  context.beginPath();
  context.roundRect(panelX, panelY, panelWidth, panelHeight, 16);
  context.fill();

  context.textAlign = "center";
  context.fillStyle = "#ffb49d";
  context.font = `700 ${Math.min(compactLayout ? 20 : 34, viewWidth * 0.09)}px "Segoe UI", Arial, sans-serif`;
  context.fillText("RACE OVER", viewWidth / 2, panelY + (compactLayout ? 20 : 48));

  context.fillStyle = "#f4f7fb";
  context.font = `500 ${Math.min(compactLayout ? 12 : 16, viewWidth * 0.045)}px "Segoe UI", Arial, sans-serif`;
  context.fillText(
    gameState.gameOverReason || "You fell into a track gap.",
    viewWidth / 2,
    panelY + (compactLayout ? 40 : 82),
  );
  context.fillStyle = "#b7c5d1";
  context.font = `400 ${Math.min(compactLayout ? 10 : 13, viewWidth * 0.038)}px "Segoe UI", Arial, sans-serif`;
  context.fillText(
    "Choose Replay below",
    viewWidth / 2,
    panelY + (compactLayout ? 57 : 108),
  );
  context.restore();
}

function gameLoop(frameTime) {
  const deltaTime = previousFrameTime
    ? Math.min((frameTime - previousFrameTime) / 1000, 0.05)
    : 0;
  previousFrameTime = frameTime;

  update(deltaTime);
  render();
  window.requestAnimationFrame(gameLoop);
}

resizeCanvas();
spawnGap();
window.addEventListener("resize", resizeCanvas);
window.addEventListener("keydown", handleKeyDown);
replayButton.addEventListener("click", replayGame);
continueButton.addEventListener("click", continueToLevel2);
for (const button of touchControls.querySelectorAll(".touch-control-button")) {
  button.addEventListener("pointerdown", handleTouchControlPointerDown);
  button.addEventListener("click", handleTouchControlClick);
}
window.requestAnimationFrame(gameLoop);
