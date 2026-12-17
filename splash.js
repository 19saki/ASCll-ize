/* ascii-ize — ASCII splash (same behavior as pixelize) */
(() => {
  const $ = (id) => document.getElementById(id);

  let CELL_SIZE = 8;
  let CELL_GAP = 2;
  let CELL_STEP = 10;
  const GRID_COLOR = "#171717";
  const CHAR_COLOR = "#dadada";
  const ASCII_CHARS = ".:+*#%@0369";
  const THRESHOLD = 0.5;
  const PUSH_RADIUS = 5;
  const PUSH_FORCE = 30;
  const SPRING = 0.025;
  const DAMPING = 0.5;
  const AUTO_ENTER_MS = 8000;

  const canvas = $("splash-canvas");
  const logoImg = $("splash-source");
  const splash = $("splash");
  const app = $("app");

  if (!canvas || !logoImg || !splash || !app) {
    window.AsciiizeSplash = { start() {}, enter() {}, done: true };
    return;
  }

  const ctx = canvas.getContext("2d", { alpha: true });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  let cols = 0;
  let rows = 0;
  let cells = [];
  let raf = 0;
  let scrambleTimer = 0;
  let mouse = { col: -999, row: -999, isMoving: false };
  let idleTimer = null;
  let running = false;
  let entering = false;
  let splashDone = false;
  let onDone = null;

  function setupCanvas() {
    CELL_SIZE = window.innerWidth < 768 ? 3 : 8;
    CELL_GAP = window.innerWidth < 768 ? 1 : 2;
    CELL_STEP = CELL_SIZE + CELL_GAP;
    cols = Math.floor(window.innerWidth / CELL_STEP);
    rows = Math.floor(window.innerHeight / CELL_STEP);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function sampleLogoIntoCells() {
    const rect = logoImg.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return;
    const logoCols = Math.max(1, Math.ceil(rect.width / CELL_STEP));
    const logoRows = Math.max(1, Math.ceil(rect.height / CELL_STEP));
    const startCol = Math.floor(rect.left / CELL_STEP);
    const startRow = Math.floor(rect.top / CELL_STEP);

    const sampleCanvas = document.createElement("canvas");
    sampleCanvas.width = logoCols;
    sampleCanvas.height = logoRows;
    const sampleCtx = sampleCanvas.getContext("2d");
    sampleCtx.fillStyle = "#000";
    sampleCtx.fillRect(0, 0, logoCols, logoRows);
    sampleCtx.drawImage(logoImg, 0, 0, logoCols, logoRows);
    const { data } = sampleCtx.getImageData(0, 0, logoCols, logoRows);

    cells = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const inLogo =
          col >= startCol && col < startCol + logoCols && row >= startRow && row < startRow + logoRows;
        let isLit = false;
        let char = " ";
        if (inLogo) {
          const idx = ((row - startRow) * logoCols + (col - startCol)) * 4;
          const brightness = (data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114) / 255;
          isLit = brightness > THRESHOLD;
          char = isLit
            ? ASCII_CHARS[Math.min(ASCII_CHARS.length - 1, Math.floor(brightness * ASCII_CHARS.length))]
            : " ";
        }
        cells.push({
          col,
          row,
          char,
          isLit,
          offsetX: 0,
          offsetY: 0,
          velX: 0,
          velY: 0,
        });
      }
    }
  }

  function renderFrame() {
    ctx.font = `${CELL_SIZE + 2}px monospace`;
    ctx.textBaseline = "top";
    ctx.textAlign = "center";
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    ctx.fillStyle = GRID_COLOR;
    for (const { col, row } of cells) {
      ctx.fillRect(col * CELL_STEP, row * CELL_STEP, CELL_SIZE, CELL_SIZE);
    }

    ctx.fillStyle = CHAR_COLOR;
    for (const { col, row, char, isLit, offsetX, offsetY } of cells) {
      if (!isLit) continue;
      const x = (col + Math.round(offsetX)) * CELL_STEP;
      const y = (row + Math.round(offsetY)) * CELL_STEP;
      ctx.fillText(char, x + CELL_SIZE / 2, y);
    }
  }

  function updatePhysics() {
    const damp = entering ? 0.92 : DAMPING;
    for (const cell of cells) {
      if (!cell.isLit) continue;
      if (!entering && mouse.isMoving) {
        const dx = cell.col + cell.offsetX - mouse.col;
        const dy = cell.row + cell.offsetY - mouse.row;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < PUSH_RADIUS && dist > 0) {
          const force = (1 - dist / PUSH_RADIUS) ** 2 * PUSH_FORCE;
          cell.velX += (dx / dist) * force;
          cell.velY += (dy / dist) * force;
        }
      }
      if (!entering) {
        cell.velX += -cell.offsetX * SPRING;
        cell.velY += -cell.offsetY * SPRING;
      }
      cell.velX *= damp;
      cell.velY *= damp;
      cell.offsetX += cell.velX;
      cell.offsetY += cell.velY;
      if (!entering) {
        if (Math.abs(cell.offsetX) < 0.01 && Math.abs(cell.velX) < 0.01) cell.offsetX = cell.velX = 0;
        if (Math.abs(cell.offsetY) < 0.01 && Math.abs(cell.velY) < 0.01) cell.offsetY = cell.velY = 0;
      }
    }
  }

  function loop() {
    if (!running) return;
    updatePhysics();
    renderFrame();
    raf = requestAnimationFrame(loop);
  }

  function init() {
    setupCanvas();
    sampleLogoIntoCells();
    renderFrame();
  }

  function waitForLayout(cb) {
    requestAnimationFrame(() => requestAnimationFrame(cb));
  }

  async function readyLogo() {
    try {
      if (typeof logoImg.decode === "function") await logoImg.decode();
    } catch {
      /* ignore */
    }
    if (!logoImg.complete) {
      await new Promise((resolve) => logoImg.addEventListener("load", resolve, { once: true }));
    }
  }

  function onMove(e) {
    mouse.col = e.clientX / CELL_STEP;
    mouse.row = e.clientY / CELL_STEP;
    mouse.isMoving = true;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      mouse.isMoving = false;
    }, 50);
  }

  function onLeave() {
    mouse.col = mouse.row = -999;
    mouse.isMoving = false;
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    clearInterval(scrambleTimer);
    window.removeEventListener("resize", init);
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("mouseleave", onLeave);
  }

  function finishEnter() {
    stop();
    splash.classList.add("is-gone");
    splash.hidden = true;
    app.hidden = false;
    requestAnimationFrame(() => app.classList.add("is-ready"));
    document.body.classList.remove("boot");
    if (typeof onDone === "function") onDone();
  }

  function enter(instant) {
    if (entering || splashDone) return;
    entering = true;
    splashDone = true;

    // Click/keyboard handlers may pass an Event; only literal true skips animation.
    if (instant === true) {
      finishEnter();
      return;
    }

    for (const cell of cells) {
      if (!cell.isLit) continue;
      const angle = Math.random() * Math.PI * 2;
      const force = 4 + Math.random() * 10;
      cell.velX += Math.cos(angle) * force;
      cell.velY += Math.sin(angle) * force;
    }

    setTimeout(() => {
      splash.classList.add("is-exiting");
      app.hidden = false;
      requestAnimationFrame(() => app.classList.add("is-ready"));
      document.body.classList.remove("boot");

      setTimeout(() => {
        stop();
        splash.classList.add("is-gone");
        splash.hidden = true;
        if (typeof onDone === "function") onDone();
      }, 820);
    }, 800);
  }

  function start(done) {
    onDone = done;
    try {
      localStorage.removeItem("ascii-ize-skip-splash");
    } catch (_) {
      /* ignore */
    }
    if (running) return;
    running = true;
    entering = false;
    splashDone = false;
    splash.hidden = false;
    splash.classList.remove("is-exiting", "is-gone");
    app.hidden = true;
    app.classList.remove("is-ready");
    document.body.classList.add("boot");

    const boot = () => {
      waitForLayout(() => {
        init();
        if (!cells.some((c) => c.isLit)) {
          setTimeout(() => {
            if (running) init();
          }, 80);
        }
        clearInterval(scrambleTimer);
        scrambleTimer = setInterval(() => {
          for (const cell of cells) {
            if (cell.isLit) cell.char = ASCII_CHARS[Math.floor(Math.random() * ASCII_CHARS.length)];
          }
          renderFrame();
        }, 50);
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(loop);
      });
    };

    readyLogo().then(boot);

    window.addEventListener("resize", init);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseleave", onLeave);

    splash.addEventListener("click", enter);
    document.addEventListener("keydown", onKey);
    setTimeout(() => {
      if (!splashDone) enter();
    }, AUTO_ENTER_MS);
  }

  function onKey(e) {
    if (splashDone) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      enter();
    }
  }

  window.AsciiizeSplash = {
    start,
    enter,
    get done() {
      return splashDone;
    },
  };
})();
