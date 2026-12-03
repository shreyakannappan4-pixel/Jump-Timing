const canvas = document.querySelector("#game-canvas");

if (!canvas) {
  throw new Error("The game canvas could not be found.");
}

const context = canvas.getContext("2d");

if (!context) {
  throw new Error("A 2D canvas context is not available in this browser.");
}

const gameState = {
  roadOffset: 0,
};

let viewWidth = 0;
let viewHeight = 0;
let previousFrameTime = 0;

function resizeCanvas() {
  const bounds = canvas.getBoundingClientRect();
  const pixelRatio = window.devicePixelRatio || 1;

  if (bounds.width === 0 || bounds.height === 0) {
    return;
  }

  viewWidth = bounds.width;
  viewHeight = bounds.height;
  canvas.width = Math.round(viewWidth * pixelRatio);
  canvas.height = Math.round(viewHeight * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
}

function update(deltaTime) {
  gameState.roadOffset = (gameState.roadOffset + deltaTime * 90) % 30;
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

function drawRunner() {
  const unit = Math.min(viewWidth, viewHeight) * 0.055;
  const centerX = viewWidth / 2;
  const feetY = viewHeight * 0.88;

  context.fillStyle = "rgba(12, 24, 28, 0.35)";
  context.beginPath();
  context.ellipse(centerX, feetY + unit * 0.08, unit * 0.82, unit * 0.2, 0, 0, Math.PI * 2);
  context.fill();

  context.lineCap = "round";
  context.lineJoin = "round";

  context.strokeStyle = "#172b3b";
  context.lineWidth = unit * 0.24;
  context.beginPath();
  context.moveTo(centerX - unit * 0.12, feetY - unit * 0.88);
  context.lineTo(centerX - unit * 0.42, feetY - unit * 0.12);
  context.lineTo(centerX - unit * 0.76, feetY - unit * 0.04);
  context.moveTo(centerX + unit * 0.12, feetY - unit * 0.88);
  context.lineTo(centerX + unit * 0.43, feetY - unit * 0.12);
  context.lineTo(centerX + unit * 0.73, feetY - unit * 0.04);
  context.stroke();

  context.fillStyle = "#e9f2e8";
  context.beginPath();
  context.ellipse(centerX - unit * 0.76, feetY - unit * 0.02, unit * 0.23, unit * 0.11, -0.12, 0, Math.PI * 2);
  context.ellipse(centerX + unit * 0.73, feetY - unit * 0.02, unit * 0.23, unit * 0.11, 0.12, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#f08c62";
  context.beginPath();
  context.roundRect(centerX - unit * 0.4, feetY - unit * 2.15, unit * 0.8, unit * 1.25, unit * 0.25);
  context.fill();

  context.strokeStyle = "#f3bb84";
  context.lineWidth = unit * 0.19;
  context.beginPath();
  context.moveTo(centerX - unit * 0.3, feetY - unit * 1.86);
  context.lineTo(centerX - unit * 0.68, feetY - unit * 1.28);
  context.moveTo(centerX + unit * 0.3, feetY - unit * 1.86);
  context.lineTo(centerX + unit * 0.58, feetY - unit * 1.42);
  context.stroke();

  context.fillStyle = "#f3c9a0";
  context.beginPath();
  context.arc(centerX, feetY - unit * 2.5, unit * 0.36, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#57c4aa";
  context.beginPath();
  context.arc(centerX, feetY - unit * 2.57, unit * 0.38, Math.PI, Math.PI * 2);
  context.lineTo(centerX + unit * 0.36, feetY - unit * 2.42);
  context.lineTo(centerX - unit * 0.36, feetY - unit * 2.42);
  context.closePath();
  context.fill();
}

function render() {
  const horizon = viewHeight * 0.55;

  context.clearRect(0, 0, viewWidth, viewHeight);
  drawSkyAndGround(horizon);
  drawGroundDetails(horizon);
  drawTrack(horizon);
  drawRunner();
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
window.addEventListener("resize", resizeCanvas);
window.requestAnimationFrame(gameLoop);
