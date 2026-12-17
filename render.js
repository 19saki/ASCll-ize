/* ascii-ize — set the grid in type and lay the saturn glow over it */
(() => {
  const WEIGHT = 700;

  function family() {
    const named = getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim();
    return named || "ui-monospace, Menlo, monospace";
  }

  let measuredFamily = "";
  let measuredAdvance = 0.6;

  function metrics() {
    const face = family();
    if (face !== measuredFamily) {
      const probe = document.createElement("canvas").getContext("2d");
      probe.font = `${WEIGHT} 100px ${face}`;
      measuredAdvance = probe.measureText("M").width / 100 || 0.6;
      measuredFamily = face;
    }
    return { family: face, advance: measuredAdvance, ratio: measuredAdvance / 1.08 };
  }

  function cellRatio() {
    return metrics().ratio;
  }

  const buffers = {
    w: 0,
    h: 0,
    half: null,
    halfCtx: null,
    haze: null,
    hazeCtx: null,
    plate: null,
    plateCtx: null,
    layer: null,
    layerCtx: null,
    mask: null,
    maskCtx: null,
  };

  function sheet(w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, w);
    canvas.height = Math.max(1, h);
    return [canvas, canvas.getContext("2d")];
  }

  function ensure(w, h) {
    if (buffers.w === w && buffers.h === h && buffers.half) return;
    buffers.w = w;
    buffers.h = h;
    [buffers.half, buffers.halfCtx] = sheet(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 4)));
    [buffers.haze, buffers.hazeCtx] = sheet(Math.max(1, Math.round(w / 14)), Math.max(1, Math.round(h / 14)));
    [buffers.plate, buffers.plateCtx] = sheet(8, 8);
    [buffers.layer, buffers.layerCtx] = sheet(w, h);
    [buffers.mask, buffers.maskCtx] = sheet(w, h);
  }

  let line = [];

  function layout(width, height, across) {
    const { advance, family: face } = metrics();
    const span = Math.max(8, across | 0);
    const short = Math.min(width, height);
    const cw = short / span;
    const size = cw / Math.max(advance, 0.01);
    const ch = size * 1.08;
    const cols = Math.max(1, Math.floor(width / cw));
    const rows = Math.max(1, Math.floor(height / ch));
    return {
      cols,
      rows,
      cw,
      ch,
      size,
      left: (width - cols * cw) / 2,
      top: (height - rows * ch) / 2,
      font: `${WEIGHT} ${size.toFixed(2)}px ${face}`,
    };
  }

  // Export is not the preview canvas. Each character keeps a fixed advance so the glyphs stay readable.
  function exportBox(cols, rows) {
    const { advance, family: face } = metrics();
    const cw = 24;
    const size = cw / Math.max(advance, 0.01);
    const ch = size * 1.08;
    const maxEdge = 8192;
    const edge = Math.max(cols * cw, rows * ch, 1);
    const scale = edge > maxEdge ? maxEdge / edge : 1;
    const cellW = cw * scale;
    const cellH = ch * scale;
    const fontSize = size * scale;
    const width = Math.max(1, Math.round(cols * cellW));
    const height = Math.max(1, Math.round(rows * cellH));
    return {
      width,
      height,
      cols,
      rows,
      cw: cellW,
      ch: cellH,
      size: fontSize,
      left: (width - cols * cellW) / 2,
      top: (height - rows * cellH) / 2,
      font: `${WEIGHT} ${fontSize.toFixed(2)}px ${face}`,
    };
  }

  function ensureLine(cols) {
    const n = cols * 2;
    if (line.length === n) return;
    line = new Array(n);
    for (let i = 1; i < n; i += 2) line[i] = 0x200b;
  }

  // One row at a time, each character followed by a zero-width space, same as the reference.
  function writeGlyphs(ctx, grid, toneIndex, box) {
    const { cols, rows, left, top, ch, font } = box;
    ensureLine(cols);
    ctx.font = font;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    if ("fontKerning" in ctx) ctx.fontKerning = "none";
    for (let r = 0; r < rows; r++) {
      let any = false;
      const row = r * cols;
      for (let c = 0; c < cols; c++) {
        const i = row + c;
        const use = grid.chars[i] !== 32 && (toneIndex == null || (grid.tone && grid.tone[i] === toneIndex));
        const code = use ? grid.chars[i] : 32;
        if (code !== 32) any = true;
        line[c * 2] = code;
      }
      if (any) ctx.fillText(String.fromCharCode.apply(null, line), left, top + r * ch);
    }
  }

  function bloom(ctx, glow, tight) {
    if (glow <= 0 && tight <= 0) return;
    const { half, halfCtx, haze, hazeCtx } = buffers;
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    for (const each of [halfCtx, hazeCtx, ctx]) {
      each.imageSmoothingEnabled = true;
      each.imageSmoothingQuality = "high";
    }
    halfCtx.clearRect(0, 0, half.width, half.height);
    halfCtx.drawImage(ctx.canvas, 0, 0, half.width, half.height);
    hazeCtx.clearRect(0, 0, haze.width, haze.height);
    hazeCtx.drawImage(half, 0, 0, haze.width, haze.height);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    if (glow > 0) {
      ctx.globalAlpha = glow;
      ctx.drawImage(haze, 0, 0, w, h);
    }
    if (tight > 0) {
      ctx.globalAlpha = tight;
      ctx.drawImage(half, 0, 0, w, h);
    }
    ctx.restore();
  }

  function vignette(ctx, amount) {
    if (amount <= 0) return;
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.hypot(w, h) * 0.55);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, `rgba(0,0,0,${amount})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  function paint(canvas, grid, state, box) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    if (w < 2 || h < 2) return;
    ensure(w, h);
    const place = box || layout(w, h, grid.cols);
    const { left, top, cw, ch, cols, rows } = place;
    const bg = window.AsciiCore.cssRgb(grid.background);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.filter = "none";
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (grid.mode === "color") {
      const plate = buffers.plate;
      const pctx = buffers.plateCtx;
      if (plate.width !== grid.cols || plate.height !== grid.rows) {
        plate.width = grid.cols;
        plate.height = grid.rows;
      }
      const img = pctx.createImageData(grid.cols, grid.rows);
      const px = img.data;
      for (let i = 0; i < grid.cols * grid.rows; i++) {
        px[i * 4] = grid.rgb[i * 3];
        px[i * 4 + 1] = grid.rgb[i * 3 + 1];
        px[i * 4 + 2] = grid.rgb[i * 3 + 2];
        px[i * 4 + 3] = 255;
      }
      pctx.putImageData(img, 0, 0);
      const layer = buffers.layerCtx;
      layer.setTransform(1, 0, 0, 1, 0, 0);
      layer.clearRect(0, 0, w, h);
      layer.imageSmoothingEnabled = false;
      layer.drawImage(plate, left, top, cols * cw, rows * ch);
      const mask = buffers.maskCtx;
      mask.setTransform(1, 0, 0, 1, 0, 0);
      mask.clearRect(0, 0, w, h);
      mask.fillStyle = "#fff";
      writeGlyphs(mask, grid, null, place);
      layer.globalCompositeOperation = "destination-in";
      layer.drawImage(buffers.mask, 0, 0);
      layer.globalCompositeOperation = "source-over";
      ctx.drawImage(buffers.layer, 0, 0);
    } else {
      const count = grid.palette.length;
      for (let t = 0; t < count; t++) {
        ctx.fillStyle = window.AsciiCore.cssRgb(grid.palette[t]);
        writeGlyphs(ctx, grid, t, place);
      }
    }

    bloom(ctx, state.glow || 0, state.bloom || 0);
    vignette(ctx, state.vignette || 0);
  }

  window.AsciiRender = {
    cellRatio,
    layout,
    exportBox,
    paint,
    ready() {
      const face = family();
      return document.fonts.load(`${WEIGHT} 40px ${face}`).catch(() => {});
    },
  };
})();
