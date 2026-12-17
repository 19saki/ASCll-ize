/* ascii-ize — sample a frame into a character grid */
(() => {
  const CLASSIC = " .:-=+*#%@";
  const DENSE = " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";
  const BAYER = new Float32Array([
    0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5,
  ].map((v) => v / 16 - 0.5));

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  function parseHex(hex) {
    let s = String(hex || "#000").replace("#", "").trim();
    if (s.length === 3) s = s.replace(/./g, "$&$&");
    const n = Number.parseInt(s, 16);
    if (!Number.isFinite(n)) return { r: 0, g: 0, b: 0 };
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function cssRgb(c) {
    return `rgb(${c.r | 0},${c.g | 0},${c.b | 0})`;
  }

  function grade(x, opt) {
    let v = clamp01((x - 0.5) * opt.contrast + 0.5 + opt.brightness);
    if (opt.gamma !== 1) v = clamp01(v) ** (1 / opt.gamma);
    if (opt.invert) v = 1 - v;
    return v;
  }

  let sampleCanvas = null;
  let sampleCtx = null;

  function ensureSample(w, h) {
    if (!sampleCanvas) {
      sampleCanvas = document.createElement("canvas");
      sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });
    }
    if (sampleCanvas.width !== w || sampleCanvas.height !== h) {
      sampleCanvas.width = w;
      sampleCanvas.height = h;
    }
    return sampleCtx;
  }

  function median4(a, b, c, d) {
    const x1 = Math.min(a, b);
    const x2 = Math.max(a, b);
    const y1 = Math.min(c, d);
    const y2 = Math.max(c, d);
    const lo = Math.min(x2, y2);
    const hi = Math.max(x1, y1);
    return (lo + hi) >> 1;
  }

  function sample(src, w, h, median) {
    const fw = median ? w * 2 : w;
    const fh = median ? h * 2 : h;
    const ctx = ensureSample(fw, fh);
    ctx.imageSmoothingEnabled = !median;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, fw, fh);
    ctx.drawImage(src, 0, 0, fw, fh);
    const img = ctx.getImageData(0, 0, fw, fh);
    if (!median) return img;
    const out = new ImageData(w, h);
    const d = img.data;
    const o = out.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i00 = ((y * 2) * fw + x * 2) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + fw * 4;
        const i11 = i01 + 4;
        const oi = (y * w + x) * 4;
        o[oi] = median4(d[i00], d[i10], d[i01], d[i11]);
        o[oi + 1] = median4(d[i00 + 1], d[i10 + 1], d[i01 + 1], d[i11 + 1]);
        o[oi + 2] = median4(d[i00 + 2], d[i10 + 2], d[i01 + 2], d[i11 + 2]);
        o[oi + 3] = median4(d[i00 + 3], d[i10 + 3], d[i01 + 3], d[i11 + 3]);
      }
    }
    return out;
  }

  function addEdge(src, w, h, amount) {
    if (!amount) return src;
    const out = new Float32Array(src.length);
    const at = (yy, xx) => src[Math.max(0, Math.min(h - 1, yy)) * w + Math.max(0, Math.min(w - 1, xx))];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const tl = at(y - 1, x - 1);
        const t = at(y - 1, x);
        const tr = at(y - 1, x + 1);
        const l = at(y, x - 1);
        const r = at(y, x + 1);
        const bl = at(y + 1, x - 1);
        const b = at(y + 1, x);
        const br = at(y + 1, x + 1);
        const gx = -tl - 2 * l - bl + tr + 2 * r + br;
        const gy = -tl - 2 * t - tr + bl + 2 * b + br;
        const mag = Math.min(1, Math.hypot(gx, gy) / 4);
        out[y * w + x] = clamp01(src[y * w + x] + amount * mag);
      }
    }
    return out;
  }

  function shadeIndex(v, n) {
    if (v <= 0) return 0;
    if (v >= 1) return n - 1;
    return Math.min(n - 1, Math.floor(v * n));
  }

  function ditherIndices(lum, w, h, levels, mode, strength) {
    const idx = new Uint16Array(lum.length);
    if ((mode !== "bayer" && mode !== "floyd") || strength <= 0) {
      for (let i = 0; i < lum.length; i++) idx[i] = shadeIndex(lum[i], levels);
      return idx;
    }
    if (mode === "bayer") {
      const amp = strength / levels;
      for (let y = 0; y < h; y++) {
        const row = y * w;
        const bRow = (y & 3) * 4;
        for (let x = 0; x < w; x++) {
          idx[row + x] = shadeIndex(lum[row + x] + BAYER[bRow + (x & 3)] * amp, levels);
        }
      }
      return idx;
    }
    const buf = new Float32Array(lum);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const id = shadeIndex(buf[i], levels);
        idx[i] = id;
        const err = (buf[i] - (id + 0.5) / levels) * strength;
        if (x + 1 < w) buf[i + 1] += err * (7 / 16);
        if (y + 1 < h) {
          if (x > 0) buf[i + w - 1] += err * (3 / 16);
          buf[i + w] += err * (5 / 16);
          if (x + 1 < w) buf[i + w + 1] += err * (1 / 16);
        }
      }
    }
    return idx;
  }

  function channelRange(box, ch) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const it of box) {
      const v = it[ch] / it.n;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return hi - lo;
  }

  function quantize(rgb, count) {
    const n = rgb.length / 3;
    const buckets = new Map();
    for (let i = 0; i < n; i++) {
      const r = rgb[i * 3];
      const g = rgb[i * 3 + 1];
      const b = rgb[i * 3 + 2];
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      let item = buckets.get(key);
      if (!item) {
        item = { r: 0, g: 0, b: 0, n: 0, key };
        buckets.set(key, item);
      }
      item.r += r;
      item.g += g;
      item.b += b;
      item.n += 1;
    }
    let boxes = [[...buckets.values()]];
    const target = Math.max(1, count | 0);
    while (boxes.length < target) {
      let bi = -1;
      let range = -1;
      let ch = "r";
      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i];
        if (box.length < 2) continue;
        const rr = channelRange(box, "r");
        const gg = channelRange(box, "g");
        const bb = channelRange(box, "b");
        const m = Math.max(rr, gg, bb);
        if (m > range) {
          range = m;
          bi = i;
          ch = rr >= gg && rr >= bb ? "r" : gg >= bb ? "g" : "b";
        }
      }
      if (bi < 0 || range < 2) break;
      const box = boxes[bi];
      box.sort((a, b) => a[ch] / a.n - b[ch] / b.n);
      const total = box.reduce((s, it) => s + it.n, 0);
      let acc = 0;
      let split = 1;
      for (let i = 0; i < box.length - 1; i++) {
        acc += box[i].n;
        if (acc >= total / 2) {
          split = i + 1;
          break;
        }
      }
      boxes.splice(bi, 1, box.slice(0, split), box.slice(split));
    }
    const built = boxes.map((box) => {
      let r = 0;
      let g = 0;
      let b = 0;
      let c = 0;
      for (const it of box) {
        r += it.r;
        g += it.g;
        b += it.b;
        c += it.n;
      }
      return {
        r: Math.round(r / c),
        g: Math.round(g / c),
        b: Math.round(b / c),
        box,
      };
    });
    const keyTo = new Map();
    built.forEach((p, i) => {
      for (const it of p.box) keyTo.set(it.key, i);
    });
    const tone = new Uint8Array(n);
    const out = new Uint8ClampedArray(n * 3);
    for (let i = 0; i < n; i++) {
      const r = rgb[i * 3];
      const g = rgb[i * 3 + 1];
      const b = rgb[i * 3 + 2];
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      const t = keyTo.get(key) || 0;
      tone[i] = t;
      const p = built[t];
      out[i * 3] = p.r;
      out[i * 3 + 1] = p.g;
      out[i * 3 + 2] = p.b;
    }
    return {
      palette: built.map(({ r, g, b }) => ({ r, g, b })),
      tone,
      rgb: out,
    };
  }

  function rampOf(opt) {
    if (opt.charset === "dense") return DENSE;
    if (opt.charset === "custom") {
      const s = String(opt.customRamp || "").replace(/\s*\n\s*/g, "");
      if ([...s].length >= 2) return s;
    }
    return CLASSIC;
  }

  function convert(canvas, opt) {
    const sw = canvas.width;
    const sh = canvas.height;
    if (sw < 1 || sh < 1) throw new Error("没有可采样的画面");
    const mode = opt.colorMode || "mono";
    const background = mode === "mono" ? parseHex(opt.dark || "#000000") : parseHex(opt.background);
    const cols = Math.max(1, opt.cols | 0);
    const rows = Math.max(1, opt.rows | 0);
    const sampled = sample(canvas, cols, rows, opt.sample === "median");
    const bg = background;
    const n = cols * rows;
    const fineRgb = new Uint8ClampedArray(n * 3);
    const lum = new Float32Array(n);
    const srcLum = new Float32Array(n);
    const data = sampled.data;
    const thr = opt.alphaThreshold ?? 0;
    for (let i = 0; i < n; i++) {
      const a = data[i * 4 + 3] / 255;
      let r;
      let g;
      let b;
      if (a <= thr) {
        r = bg.r;
        g = bg.g;
        b = bg.b;
      } else {
        r = data[i * 4] * a + bg.r * (1 - a);
        g = data[i * 4 + 1] * a + bg.g * (1 - a);
        b = data[i * 4 + 2] * a + bg.b * (1 - a);
      }
      const sr = r;
      const sg = g;
      const sb = b;
      r = grade(sr / 255, opt) * 255;
      g = grade(sg / 255, opt) * 255;
      b = grade(sb / 255, opt) * 255;
      fineRgb[i * 3] = r;
      fineRgb[i * 3 + 1] = g;
      fineRgb[i * 3 + 2] = b;
      lum[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      srcLum[i] = (0.299 * sr + 0.587 * sg + 0.114 * sb) / 255;
    }
    const glyphLum = addEdge(lum, cols, rows, opt.edge || 0);
    const chars = new Uint32Array(cols * rows);
    const cellRgb = new Uint8ClampedArray(cols * rows * 3);
    const ramp = [...rampOf(opt)];
    const idx = ditherIndices(glyphLum, cols, rows, ramp.length, opt.dither, opt.ditherStrength ?? 1);
    const whiteCut = opt.blankWhiteOn ? opt.blankWhite ?? 0.92 : 2;
    const blackCut = opt.blankBlackOn ? opt.blankBlack ?? 0.08 : -1;
    for (let i = 0; i < cols * rows; i++) {
      const bright = srcLum[i];
      chars[i] = bright >= whiteCut || bright <= blackCut ? 32 : ramp[idx[i]].codePointAt(0);
      cellRgb[i * 3] = fineRgb[i * 3];
      cellRgb[i * 3 + 1] = fineRgb[i * 3 + 1];
      cellRgb[i * 3 + 2] = fineRgb[i * 3 + 2];
    }

    let palette = null;
    let tone = null;
    let rgb = cellRgb;
    if (mode === "mono") {
      const light = parseHex(opt.light || "#d8ffe8");
      palette = [light];
      tone = new Uint8Array(cols * rows);
      rgb = new Uint8ClampedArray(cols * rows * 3);
      for (let i = 0; i < cols * rows; i++) {
        rgb[i * 3] = light.r;
        rgb[i * 3 + 1] = light.g;
        rgb[i * 3 + 2] = light.b;
      }
    } else if (mode === "tones") {
      const q = quantize(cellRgb, opt.toneCount || 12);
      palette = q.palette.length ? q.palette : [parseHex(opt.light || "#ffffff")];
      tone = q.tone;
      rgb = q.rgb;
    }

    return {
      cols,
      rows,
      chars,
      rgb,
      tone,
      palette,
      mode,
      background: bg,
      charset: opt.charset || "classic",
    };
  }

  function esc(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function cellColor(grid, i) {
    if (grid.tone && grid.palette) return grid.palette[grid.tone[i]] || grid.palette[0];
    return { r: grid.rgb[i * 3], g: grid.rgb[i * 3 + 1], b: grid.rgb[i * 3 + 2] };
  }

  function toText(grid) {
    const lines = [];
    for (let y = 0; y < grid.rows; y++) {
      let s = "";
      const row = y * grid.cols;
      for (let x = 0; x < grid.cols; x++) s += String.fromCodePoint(grid.chars[row + x]);
      lines.push(s);
    }
    return lines.join("\n");
  }

  function toHtml(grid) {
    const bg = cssRgb(grid.background);
    let body = "";
    for (let y = 0; y < grid.rows; y++) {
      const row = y * grid.cols;
      let run = "";
      let color = "";
      const flush = () => {
        if (!run) return;
        body += `<span style="color:${color}">${esc(run)}</span>`;
        run = "";
      };
      for (let x = 0; x < grid.cols; x++) {
        const c = cssRgb(cellColor(grid, row + x));
        const ch = String.fromCodePoint(grid.chars[row + x]);
        if (c !== color) {
          flush();
          color = c;
        }
        run += `${ch}\u200b`;
      }
      flush();
      body += "\n";
    }
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>ASCII-ize</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@700&display=swap" rel="stylesheet">
<style>
  html, body { height: 100%; }
  body {
    margin: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: ${bg};
  }
  pre {
    margin: 0;
    background: ${bg};
    color: #eee;
    font-family: "JetBrains Mono", ui-monospace, monospace;
    font-weight: 700;
    font-size: 14px;
    line-height: 1.08;
    letter-spacing: 0;
    font-kerning: none;
    font-variant-ligatures: none;
    white-space: pre;
    text-align: center;
  }
</style>
</head>
<body>
<pre>${body}</pre>
</body>
</html>
`;
  }

  window.AsciiCore = { convert, toText, toHtml, parseHex, cssRgb };
})();
