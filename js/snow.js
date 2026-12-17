const FLAKE_DENSITY = 1 / 26000;
const MIN_FLAKES = 24;
const MAX_FLAKES = 110;
const MAX_FRAME_MS = 64;

function randomRange(min, max) {
  return min + Math.random() * (max - min);
}

/**
 * Falling snow for the Christmas backdrop. Draws one static frame when the
 * visitor prefers reduced motion, and pauses while the tab is hidden.
 */
export function startSnow() {
  const canvas = document.getElementById("snow");
  const context = canvas?.getContext("2d");
  if (!canvas || !context) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let flakes = [];
  let width = 0;
  let height = 0;
  let frame = 0;
  let lastTime = 0;
  let running = false;

  function createFlake() {
    const depth = Math.random();
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      radius: 0.6 + depth * 1.9,
      speed: 8 + depth * 26,
      drift: randomRange(-10, 10),
      phase: randomRange(0, Math.PI * 2),
      alpha: 0.25 + depth * 0.55
    };
  }

  function draw() {
    context.clearRect(0, 0, width, height);
    context.fillStyle = "#ffffff";
    for (const flake of flakes) {
      context.globalAlpha = flake.alpha;
      context.beginPath();
      context.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const target = Math.round(Math.min(MAX_FLAKES, Math.max(MIN_FLAKES, width * height * FLAKE_DENSITY)));
    while (flakes.length < target) flakes.push(createFlake());
    flakes.length = target;
    draw();
  }

  function step(time) {
    if (!running) return;
    const delta = Math.min(MAX_FRAME_MS, lastTime ? time - lastTime : 16) / 1000;
    lastTime = time;
    for (const flake of flakes) {
      flake.y += flake.speed * delta;
      flake.phase += delta * 0.6;
      flake.x += (flake.drift + Math.sin(flake.phase) * 12) * delta;
      if (flake.y - flake.radius > height) {
        flake.y = -flake.radius;
        flake.x = Math.random() * width;
      }
      if (flake.x < -20) flake.x = width + 10;
      else if (flake.x > width + 20) flake.x = -10;
    }
    draw();
    frame = requestAnimationFrame(step);
  }

  function start() {
    if (running || reduceMotion.matches) return;
    running = true;
    lastTime = 0;
    frame = requestAnimationFrame(step);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(frame);
  }

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const wasRunning = running;
      stop();
      resize();
      if (wasRunning) start();
    }, 150);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else start();
  });
  reduceMotion.addEventListener("change", () => {
    if (reduceMotion.matches) {
      stop();
      draw();
    } else start();
  });

  resize();
  start();
}
