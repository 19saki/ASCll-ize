/* ascii-ize — move the picture before it is sampled. Phase is 0..1 and loops. */
(() => {
  const TAU = Math.PI * 2;

  function css(hex) {
    return window.AsciiCore.cssRgb(window.AsciiCore.parseHex(hex));
  }

  function fitDest(dest, src) {
    if (dest.width !== src.width || dest.height !== src.height) {
      dest.width = src.width;
      dest.height = src.height;
    }
  }

  function blit(ctx, src, bg, { z = 1, x = 0, y = 0, rot = 0, filter = "none" } = {}) {
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = "none";
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.filter = filter;
    ctx.translate(w / 2 + x, h / 2 + y);
    ctx.rotate(rot);
    ctx.scale(z, z);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = "none";
  }

  function blitAround(ctx, src, bg, px, py, rot) {
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = "none";
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.translate(px, py);
    ctx.rotate(rot);
    ctx.drawImage(src, -px, -py);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  function apply(src, dest, state, phase) {
    if (!src || src.width < 1 || src.height < 1) return;
    fitDest(dest, src);
    const ctx = dest.getContext("2d");
    const bg = css(state.background);
    const amount = state.motionAmount || 0;
    const mode = amount <= 0 ? "none" : state.motion;
    const swing = 0.5 - 0.5 * Math.cos(phase * TAU);
    if (mode === "kenburns") {
      const z = 1 + amount * 0.28 * swing;
      const x = Math.sin(phase * TAU) * amount * src.width * 0.06;
      const y = Math.sin(phase * TAU * 2) * amount * src.height * 0.035;
      blit(ctx, src, bg, { z, x, y });
      return;
    }
    if (mode === "rotate") {
      const px = Math.min(src.width, Math.max(0, (state.pivotX ?? 0.5) * src.width));
      const py = Math.min(src.height, Math.max(0, (state.pivotY ?? 0.5) * src.height));
      blitAround(ctx, src, bg, px, py, phase * TAU);
      return;
    }
    if (mode === "drift") {
      const z = 1 + amount * 0.18;
      const x = Math.sin(phase * TAU) * amount * src.width * 0.07;
      const y = Math.cos(phase * TAU) * amount * src.height * 0.05;
      blit(ctx, src, bg, { z, x, y });
      return;
    }
    if (mode === "pulse") {
      const b = 1 + Math.sin(phase * TAU) * amount * 0.35;
      blit(ctx, src, bg, { filter: `brightness(${b})` });
      return;
    }
    blit(ctx, src, bg, {});
  }

  window.AsciiMotion = { apply };
})();
