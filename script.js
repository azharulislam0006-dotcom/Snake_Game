(() => {
  // ===== Canvas setup =====
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("score");
  const highEl = document.getElementById("highScore");

  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayText = document.getElementById("overlayText");
  const btnStart = document.getElementById("btnStart");
  const btnRestart = document.getElementById("btnRestart");

  // ===== Game settings =====
  // Use a logical grid for movement, but draw it smoothly (no visible grid).
  const CELL = 18;                      // size of one movement cell in pixels
  const COLS = Math.floor(canvas.width / CELL);
  const ROWS = Math.floor(canvas.height / CELL);

  const START_SPEED = 8;                // steps per second
  const SPEED_STEP_EVERY = 6;           // speed up every X foods
  const SPEED_STEP = 1;                 // increase in steps/sec

  const STORAGE_KEY = "forestSnake_highScore_v1";

  // ===== State =====
  let snake, dir, nextDir, food, score, highScore;
  let running = false;
  let paused = false;
  let gameOver = false;

  // Fixed timestep
  let stepPerSecond = START_SPEED;
  let stepMs = 1000 / stepPerSecond;
  let acc = 0;
  let lastT = 0;

  // ===== Utilities =====
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

  function loadHighScore() {
    const v = Number(localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(v) ? v : 0;
  }

  function saveHighScore(v) {
    localStorage.setItem(STORAGE_KEY, String(v));
  }

  function same(a, b) {
    return a.x === b.x && a.y === b.y;
  }

  function isOnSnake(cell) {
    return snake.some(s => same(s, cell));
  }

  function randomEmptyCell() {
    // Try a few random attempts first
    for (let i = 0; i < 200; i++) {
      const c = { x: randInt(1, COLS - 2), y: randInt(1, ROWS - 2) };
      if (!isOnSnake(c)) return c;
    }
    // Fallback scan
    for (let y = 1; y < ROWS - 1; y++) {
      for (let x = 1; x < COLS - 1; x++) {
        const c = { x, y };
        if (!isOnSnake(c)) return c;
      }
    }
    return { x: 2, y: 2 };
  }

  function setSpeedFromScore() {
    const bumps = Math.floor(score / SPEED_STEP_EVERY);
    stepPerSecond = START_SPEED + bumps * SPEED_STEP;
    stepMs = 1000 / stepPerSecond;
  }

  // ===== Drawing (smooth, forest vibe) =====
  function drawBackground() {
    // Forest gradient
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, "#06140b");
    g.addColorStop(0.55, "#0a2b16");
    g.addColorStop(1, "#061b0d");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Soft vignette
    const v = ctx.createRadialGradient(
      canvas.width * 0.5, canvas.height * 0.45, 50,
      canvas.width * 0.5, canvas.height * 0.45, canvas.width * 0.75
    );
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(0,0,0,0.45)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Very subtle “leafy” noise dots (no grid)
    ctx.globalAlpha = 0.07;
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * canvas.width;
      const y = Math.random() * canvas.height;
      const r = Math.random() * 2 + 0.6;
      ctx.beginPath();
      ctx.fillStyle = "rgba(200,255,210,1)";
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function cellToPx(c) {
    return {
      x: c.x * CELL,
      y: c.y * CELL
    };
  }

  function roundRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawWalls() {
    // Draw a clean border, not a grid.
    const pad = 8;
    ctx.save();
    ctx.globalAlpha = 0.95;

    // Outer glow
    ctx.shadowColor = "rgba(70, 210, 106, 0.15)";
    ctx.shadowBlur = 18;

    roundRect(pad, pad, canvas.width - pad * 2, canvas.height - pad * 2, 20);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(180,255,200,0.10)";
    ctx.stroke();

    ctx.restore();
  }

  function drawFood() {
    const p = cellToPx(food);
    const cx = p.x + CELL / 2;
    const cy = p.y + CELL / 2;

    // Berry-like fruit
    const r = CELL * 0.34;

    // Glow
    ctx.save();
    ctx.shadowColor = "rgba(255, 90, 112, 0.35)";
    ctx.shadowBlur = 14;

    const g = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r * 1.2);
    g.addColorStop(0, "#ffb0bd");
    g.addColorStop(0.45, "#ff5a70");
    g.addColorStop(1, "#b8122c");

    ctx.beginPath();
    ctx.fillStyle = g;
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Tiny leaf
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.fillStyle = "rgba(70,210,106,0.85)";
    ctx.ellipse(cx + r * 0.25, cy - r * 0.75, r * 0.55, r * 0.22, -0.6, 0, Math.PI * 2);
    ctx.fill();

    // Highlight
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.fillStyle = "#fff";
    ctx.arc(cx - r * 0.25, cy - r * 0.25, r * 0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawSnake() {
    // Draw segments as rounded “capsules” with subtle shading.
    for (let i = snake.length - 1; i >= 0; i--) {
      const s = snake[i];
      const p = cellToPx(s);
      const x = p.x + 2;
      const y = p.y + 2;
      const w = CELL - 4;
      const h = CELL - 4;

      const t = i / Math.max(1, snake.length - 1); // 0 head -> 1 tail
      const alpha = clamp(1 - t * 0.25, 0.7, 1);

      // Segment gradient
      const gx = x + w * 0.25;
      const gy = y + h * 0.25;
      const g = ctx.createRadialGradient(gx, gy, 2, x + w / 2, y + h / 2, w);
      g.addColorStop(0, `rgba(136,255,176,${0.85 * alpha})`);
      g.addColorStop(0.55, `rgba(70,210,106,${0.85 * alpha})`);
      g.addColorStop(1, `rgba(12,110,60,${0.9 * alpha})`);

      ctx.save();
      if (i === 0) {
        ctx.shadowColor = "rgba(70,210,106,0.25)";
        ctx.shadowBlur = 18;
      } else {
        ctx.shadowColor = "rgba(0,0,0,0.15)";
        ctx.shadowBlur = 8;
      }

      roundRect(x, y, w, h, 10);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();

      // Head details
      if (i === 0) drawHeadEyes(s);
    }
  }

  function drawHeadEyes(headCell) {
    const p = cellToPx(headCell);
    const cx = p.x + CELL / 2;
    const cy = p.y + CELL / 2;

    // Place eyes based on direction
    let ex1 = 0, ey1 = 0, ex2 = 0, ey2 = 0;
    const d = dir;

    if (d.x === 1) { // right
      ex1 = cx + 4; ey1 = cy - 4;
      ex2 = cx + 4; ey2 = cy + 4;
    } else if (d.x === -1) { // left
      ex1 = cx - 4; ey1 = cy - 4;
      ex2 = cx - 4; ey2 = cy + 4;
    } else if (d.y === 1) { // down
      ex1 = cx - 4; ey1 = cy + 4;
      ex2 = cx + 4; ey2 = cy + 4;
    } else { // up
      ex1 = cx - 4; ey1 = cy - 4;
      ex2 = cx + 4; ey2 = cy - 4;
    }

    ctx.save();
    ctx.globalAlpha = 0.95;

    // Eye whites
    ctx.fillStyle = "rgba(240,255,245,0.95)";
    ctx.beginPath(); ctx.arc(ex1, ey1, 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(ex2, ey2, 2.4, 0, Math.PI * 2); ctx.fill();

    // Pupils
    ctx.fillStyle = "rgba(8,20,11,0.9)";
    ctx.beginPath(); ctx.arc(ex1, ey1, 1.1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(ex2, ey2, 1.1, 0, Math.PI * 2); ctx.fill();

    ctx.restore();
  }

  function render() {
    drawBackground();
    drawWalls();
    drawFood();
    drawSnake();

    // Pause hint
    if (running && paused && !gameOver) {
      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "rgba(235,255,238,0.95)";
      ctx.font = "700 26px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Arial";
      ctx.textAlign = "center";
      ctx.fillText("Paused", canvas.width / 2, canvas.height / 2 - 6);
      ctx.font = "400 14px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Arial";
      ctx.fillStyle = "rgba(235,255,238,0.75)";
      ctx.fillText("Press Space to resume", canvas.width / 2, canvas.height / 2 + 18);
      ctx.restore();
    }
  }

  // ===== Game logic =====
  function resetGame() {
    score = 0;
    setSpeedFromScore();
    scoreEl.textContent = "0";

    // Start snake near middle, length 4
    const start = { x: Math.floor(COLS / 2), y: Math.floor(ROWS / 2) };
    snake = [
      { x: start.x,     y: start.y },
      { x: start.x - 1, y: start.y },
      { x: start.x - 2, y: start.y },
      { x: start.x - 3, y: start.y },
    ];

    dir = { x: 1, y: 0 };
    nextDir = { x: 1, y: 0 };

    food = randomEmptyCell();

    running = false;
    paused = false;
    gameOver = false;

    overlayTitle.textContent = "Forest Snake";
    overlayText.textContent = "Eat the forest fruit. Don’t hit walls or yourself.";
    overlay.style.display = "flex";

    render();
  }

  function startGame() {
    if (gameOver) resetGame();
    running = true;
    paused = false;
    gameOver = false;
    overlay.style.display = "none";
    lastT = performance.now();
    acc = 0;
    requestAnimationFrame(loop);
  }

  function endGame(reasonText) {
    running = false;
    paused = false;
    gameOver = true;

    overlayTitle.textContent = "Game Over";
    overlayText.textContent = reasonText + " Press Restart (or R).";
    overlay.style.display = "flex";
  }

  function step() {
    // Apply buffered direction once per step
    dir = nextDir;

    const head = snake[0];
    const next = { x: head.x + dir.x, y: head.y + dir.y };

    // Wall collision
    // Treat outer boundary (0 and COLS-1 etc.) as walls, so we keep a clean border feel.
    if (next.x <= 0 || next.x >= COLS - 1 || next.y <= 0 || next.y >= ROWS - 1) {
      endGame("You hit the wall.");
      return;
    }

    // Self collision (check against current body)
    if (snake.some(seg => same(seg, next))) {
      endGame("You ran into yourself.");
      return;
    }

    // Move: add head
    snake.unshift(next);

    // Eat food
    if (same(next, food)) {
      score++;
      scoreEl.textContent = String(score);

      // High score
      if (score > highScore) {
        highScore = score;
        highEl.textContent = String(highScore);
        saveHighScore(highScore);
      }

      // Speed up smoothly by score
      setSpeedFromScore();

      // New food
      food = randomEmptyCell();
    } else {
      // Normal move: remove tail
      snake.pop();
    }
  }

  function loop(t) {
    if (!running) return;         // stop moving on game over
    if (paused) {                // still render paused frame
      render();
      requestAnimationFrame(loop);
      return;
    }

    const dt = t - lastT;
    lastT = t;
    acc += dt;

    // Prevent spiral of death if tab was inactive
    acc = Math.min(acc, 150);

    while (acc >= stepMs) {
      step();
      if (!running) break;       // game ended during step
      acc -= stepMs;
    }

    render();
    requestAnimationFrame(loop);
  }

  // ===== Input =====
  function setDirection(dx, dy) {
    if (!running && !gameOver) return;

    // Prevent instant reverse into itself
    if (dx === -dir.x && dy === -dir.y) return;

    nextDir = { x: dx, y: dy };
  }

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();

    if (k === " " || e.code === "Space") {
      if (!running && !gameOver) return;
      paused = !paused;
      if (running && !gameOver) overlay.style.display = paused ? "none" : "none";
      e.preventDefault();
      return;
    }

    if (k === "r") {
      resetGame();
      startGame();
      return;
    }

    // Start from keyboard if overlay shown
    if (!running && !gameOver && (k === "enter")) {
      startGame();
      return;
    }

    // Movement
    if (k === "arrowup" || k === "w") setDirection(0, -1);
    else if (k === "arrowdown" || k === "s") setDirection(0, 1);
    else if (k === "arrowleft" || k === "a") setDirection(-1, 0);
    else if (k === "arrowright" || k === "d") setDirection(1, 0);
  });

  // Buttons
  btnStart.addEventListener("click", () => startGame());
  btnRestart.addEventListener("click", () => {
    resetGame();
    startGame();
  });

  // ===== Init =====
  highScore = loadHighScore();
  highEl.textContent = String(highScore);

  resetGame();
})();