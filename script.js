const canvas = document.querySelector("#game-canvas");
const context = canvas.getContext("2d");

function renderBackground() {
  const { width, height } = canvas;
  const horizon = height * 0.58;

  const sky = context.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#183648");
  sky.addColorStop(1, "#78b8a5");
  context.fillStyle = sky;
  context.fillRect(0, 0, width, horizon);

  context.fillStyle = "#477a57";
  context.fillRect(0, horizon, width, height - horizon);

  context.fillStyle = "#303941";
  context.beginPath();
  context.moveTo(width * 0.39, horizon);
  context.lineTo(width * 0.61, horizon);
  context.lineTo(width * 0.94, height);
  context.lineTo(width * 0.06, height);
  context.closePath();
  context.fill();

  context.strokeStyle = "#e6e2ca";
  context.lineWidth = 5;
  context.setLineDash([24, 20]);
  context.beginPath();
  context.moveTo(width / 2, horizon + 8);
  context.lineTo(width / 2, height);
  context.stroke();
  context.setLineDash([]);
}

renderBackground();
