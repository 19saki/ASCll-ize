/* ascii-ize — shell, playback, compare, export */
(() => {
  const STORE = "ascii-ize-settings";
  const $ = (id) => document.getElementById(id);

  const DEFAULTS = {
    cols: 100,
    lock: "width",
    aspect: 0.55,
    aspectAuto: true,
    charset: "classic",
    customRamp: " .:-=+*#%@",
    sample: "average",
    colorMode: "mono",
    dark: "#04140c",
    light: "#7cff6b",
    background: "#07080c",
    toneCount: 12,
    glow: 0.45,
    bloom: 0.4,
    vignette: 0.35,
    motion: "none",
    motionAmount: 0.35,
    pivotX: 0.5,
    pivotY: 0.5,
    loopSeconds: 8,
    brightness: 0,
    contrast: 1.15,
    gamma: 1,
    edge: 0.15,
    alphaThreshold: 0.1,
    blankWhiteOn: false,
    blankBlackOn: false,
    blankWhite: 0.92,
    blankBlack: 0.08,
    dither: "none",
    ditherStrength: 0.65,
    invert: false,
    speed: 1,
    compareMode: "side",
    overlayOpacity: 0.35,
    zoom: 1,
    sliderPos: 0.5,
  };

  const ADJUST_KEYS = [
    "brightness",
    "contrast",
    "gamma",
    "edge",
    "alphaThreshold",
    "blankWhiteOn",
    "blankBlackOn",
    "blankWhite",
    "blankBlack",
    "dither",
    "ditherStrength",
    "invert",
  ];

  const PERSIST_KEYS = [...Object.keys(DEFAULTS)];

  const NUMERIC = new Set([
    "cols",
    "aspect",
    "toneCount",
    "glow",
    "bloom",
    "vignette",
    "motionAmount",
    "pivotX",
    "pivotY",
    "loopSeconds",
    "brightness",
    "contrast",
    "gamma",
    "edge",
    "alphaThreshold",
    "blankWhite",
    "blankBlack",
    "ditherStrength",
    "speed",
    "overlayOpacity",
    "zoom",
    "sliderPos",
  ]);

  const CHARSET_HELP = {
    classic: "从暗到亮十级，空格是最暗的一档。",
    dense: "更密的 ASCII 梯度，灰阶更细。",
    custom: "从左到右是从暗到亮，至少两个字符。",
  };

  const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;

  const state = { ...DEFAULTS };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  const viewRoot = $("view-root");
  const panes = $("panes");
  const sourceFrame = $("source-frame");
  const stage = $("stage");
  const sourceView = $("source-view");
  const view = $("view");
  const sliderSource = $("slider-source");
  const overlaySource = $("overlay-source");
  const compareSlider = $("compare-slider");
  const compareHandle = $("compare-handle");
  const statusEl = $("status");
  const fileInput = $("file");
  const presetFile = $("preset-file");
  const playBtn = $("play-toggle");
  const recordBtn = $("record");
  const shortcuts = $("shortcuts-dialog");

  const motionCanvas = document.createElement("canvas");

  let media = null;
  let lastGrid = null;
  let playing = true;
  let clock = 0;
  let seen = true;
  let raf = 0;
  let lastTick = 0;
  let fps = 0;
  let fpsCount = 0;
  let fpsStamp = 0;
  let recorder = null;
  let statusAt = 0;

  function clamp(v, a, b) {
    return Math.min(b, Math.max(a, v));
  }

  function sanitize() {
    state.cols = clamp(Math.round(Number(state.cols) || 100), 24, 200);
    state.aspect = clamp(Number(state.aspect) || 0.55, 0.35, 1);
    state.aspectAuto = !!state.aspectAuto;
    state.toneCount = clamp(Math.round(Number(state.toneCount) || 12), 4, 16);
    state.glow = clamp(Number(state.glow) || 0, 0, 1);
    state.bloom = clamp(Number(state.bloom) || 0, 0, 1);
    state.vignette = clamp(Number(state.vignette) || 0, 0, 1);
    state.motionAmount = clamp(Number(state.motionAmount) || 0, 0, 1);
    state.pivotX = clamp(Number(state.pivotX ?? 0.5), 0, 1);
    state.pivotY = clamp(Number(state.pivotY ?? 0.5), 0, 1);
    state.loopSeconds = clamp(Number(state.loopSeconds) || 8, 2, 30);
    state.brightness = clamp(Number(state.brightness) || 0, -0.4, 0.4);
    state.contrast = clamp(Number(state.contrast) || 1, 0.4, 2.2);
    state.gamma = clamp(Number(state.gamma) || 1, 0.4, 2.5);
    state.edge = clamp(Number(state.edge) || 0, 0, 1);
    state.alphaThreshold = clamp(Number(state.alphaThreshold) || 0, 0, 1);
    state.blankWhiteOn = !!state.blankWhiteOn;
    state.blankBlackOn = !!state.blankBlackOn;
    state.blankWhite = clamp(Number(state.blankWhite ?? 0.92), 0.5, 1);
    state.blankBlack = clamp(Number(state.blankBlack ?? 0.08), 0, 0.5);
    state.ditherStrength = clamp(Number(state.ditherStrength) || 0, 0, 1);
    state.speed = clamp(Number(state.speed) || 1, 0.25, 2);
    state.overlayOpacity = clamp(Number(state.overlayOpacity) || 0, 0, 1);
    state.zoom = clamp(Number(state.zoom) || 1, 1, 8);
    state.sliderPos = clamp(Number(state.sliderPos) || 0.5, 0, 1);
    state.invert = !!state.invert;
    if (!["width", "height"].includes(state.lock)) state.lock = "width";
    if (!["classic", "dense", "custom"].includes(state.charset)) state.charset = "classic";
    if (!["average", "median"].includes(state.sample)) state.sample = "average";
    if (!["mono", "tones", "color"].includes(state.colorMode)) state.colorMode = "mono";
    if (!["none", "kenburns", "rotate", "drift", "pulse"].includes(state.motion)) state.motion = "none";
    if (!["none", "bayer", "floyd"].includes(state.dither)) state.dither = "none";
    if (!["side", "slider", "overlay"].includes(state.compareMode)) state.compareMode = "side";
    for (const key of ["dark", "light", "background", "customRamp"]) {
      if (typeof state[key] !== "string") state[key] = DEFAULTS[key];
    }
  }

  function setStatus(text, isError) {
    statusEl.textContent = text;
    statusEl.classList.toggle("error", !!isError);
  }

  function pct(v) {
    return `${Math.round(v * 100)}%`;
  }

  function signed(v) {
    return `${v >= 0 ? "+" : ""}${v.toFixed(2)}`;
  }

  function paintLabels() {
    const labels = {
      cols: (v) => String(v),
      glow: pct,
      bloom: pct,
      vignette: pct,
      motionAmount: pct,
      pivotX: pct,
      pivotY: pct,
      loopSeconds: (v) => Number(v).toFixed(1),
      brightness: signed,
      contrast: (v) => Number(v).toFixed(2),
      gamma: (v) => Number(v).toFixed(2),
      edge: pct,
      alphaThreshold: pct,
      blankWhite: pct,
      blankBlack: pct,
      ditherStrength: pct,
      speed: (v) => `${Number(v).toFixed(2)}×`,
      toneCount: (v) => String(v),
    };
    for (const [key, fmt] of Object.entries(labels)) {
      const el = $(`${key}-val`);
      if (el) el.textContent = fmt(state[key]);
    }
    $("zoom").value = String(state.zoom);
    $("zoom-val").textContent = `${Math.round(state.zoom * 100)}%`;
    $("charset-help").textContent = CHARSET_HELP[state.charset] || "";
    const hint = $("custom-hint");
    const hasCjk = CJK.test(state.customRamp || "");
    hint.hidden = state.charset !== "custom";
    hint.classList.toggle("warn", hasCjk);
    hint.textContent = hasCjk
      ? "里面有中文。不要输入中文，汉字宽度和现在的格子对不齐。"
      : "不要输入中文。汉字和拉丁字符不是同一个宽度，目前对不齐。";
    paintPlay();
  }

  function setPressed(selector, attr, value) {
    document.querySelectorAll(selector).forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset[attr] === value));
    });
  }

  function syncVisibility() {
    const mono = state.colorMode === "mono";
    const tones = state.colorMode === "tones";
    $("dark-field").hidden = !mono;
    $("light-field").hidden = !mono;
    $("tone-field").hidden = !tones;
    $("background").closest("label").hidden = mono;
    $("custom-ramp").hidden = state.charset !== "custom";
    $("blank-white-field").hidden = !state.blankWhiteOn;
    $("blank-black-field").hidden = !state.blankBlackOn;
    $("motion-fields").hidden = state.motion === "none";
    $("pivot-fields").hidden = state.motion !== "rotate";
    $("overlay-field").hidden = state.compareMode !== "overlay";
  }

  function updateCompare() {
    panes.dataset.compare = state.compareMode;
    compareSlider.hidden = state.compareMode !== "slider";
    sliderSource.hidden = state.compareMode !== "slider";
    overlaySource.hidden = state.compareMode !== "overlay";
    overlaySource.style.opacity = String(state.overlayOpacity);
    setPressed("#compare-mode button", "compare", state.compareMode);
    if (state.compareMode === "slider") {
      const pctValue = state.sliderPos * 100;
      compareHandle.style.left = `${pctValue}%`;
      view.style.clipPath = `inset(0 0 0 ${pctValue}%)`;
    } else {
      view.style.clipPath = "";
    }
  }

  function syncControls() {
    sanitize();
    for (const el of document.querySelectorAll("[data-key]")) {
      const key = el.dataset.key;
      if (!(key in state)) continue;
      if (el.type === "checkbox") el.checked = !!state[key];
      else el.value = state[key];
    }
    setPressed("#lock-mode button", "lock", state.lock);
    setPressed("#charset-mode button", "charset", state.charset);
    setPressed("#color-mode button", "color", state.colorMode);
    setPressed("#sample-mode button", "sample", state.sample);
    setPressed("#dither-mode button", "dither", state.dither);
    setPressed("#motion-mode button", "motion", state.motion);
    paintLabels();
    syncVisibility();
    updateCompare();
  }

  function save() {
    const data = {};
    for (const key of PERSIST_KEYS) data[key] = state[key];
    try {
      localStorage.setItem(STORE, JSON.stringify(data));
    } catch {
      /* private mode */
    }
  }

  function loadStore() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE) || "null");
      if (!raw || typeof raw !== "object") return;
      for (const key of PERSIST_KEYS) if (key in raw) state[key] = raw[key];
      if (!("blankWhiteOn" in raw) && raw.blankOn) state.blankWhiteOn = true;
      if (!("blankBlackOn" in raw) && raw.blankOn) state.blankBlackOn = true;
    } catch {
      /* ignore broken storage */
    }
    sanitize();
  }

  function commit() {
    sanitize();
    syncControls();
    save();
    syncPlayback();
    kick();
  }

  function copyInto(dest, src) {
    if (!src || src.width < 1) return;
    if (dest.width !== src.width || dest.height !== src.height) {
      dest.width = src.width;
      dest.height = src.height;
    }
    const ctx = dest.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(src, 0, 0);
  }

  function place(el, frame, cssW, cssH) {
    const ox = (frame.clientWidth - cssW) / 2 + state.panX;
    const oy = (frame.clientHeight - cssH) / 2 + state.panY;
    el.style.width = `${cssW}px`;
    el.style.height = `${cssH}px`;
    el.style.left = `${ox}px`;
    el.style.top = `${oy}px`;
  }

  function fitView() {
    if (!media || motionCanvas.width < 1) return false;
    const aspect = motionCanvas.width / motionCanvas.height;
    const frames = state.compareMode === "side" ? [sourceFrame, stage] : [stage];
    let cssW = Infinity;
    let cssH = Infinity;
    for (const frame of frames) {
      const mw = frame.clientWidth;
      const mh = frame.clientHeight;
      if (mw < 2 || mh < 2) continue;
      let w = mw;
      let h = w / aspect;
      if (h > mh) {
        h = mh;
        w = h * aspect;
      }
      cssW = Math.min(cssW, w);
      cssH = Math.min(cssH, h);
    }
    if (!Number.isFinite(cssW) || cssW < 2) return false;
    cssW = Math.max(1, Math.round(cssW * state.zoom));
    cssH = Math.max(1, Math.round(cssH * state.zoom));
    const limitW = Math.min(...frames.map((frame) => frame.clientWidth));
    const limitH = Math.min(...frames.map((frame) => frame.clientHeight));
    const maxX = Math.max(0, (cssW - limitW) / 2);
    const maxY = Math.max(0, (cssH - limitH) / 2);
    state.panX = clamp(state.panX || 0, -maxX, maxX);
    state.panY = clamp(state.panY || 0, -maxY, maxY);

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let bw = Math.max(1, Math.round(cssW * dpr));
    let bh = Math.max(1, Math.round(cssH * dpr));
    const cap = 1600;
    const sc = Math.min(1, cap / Math.max(bw, bh));
    bw = Math.max(1, Math.round(bw * sc));
    bh = Math.max(1, Math.round(bh * sc));
    if (view.width !== bw || view.height !== bh) {
      view.width = bw;
      view.height = bh;
    }

    if (state.compareMode === "side") {
      place(sourceView, sourceFrame, cssW, cssH);
      place($("source-checker"), sourceFrame, cssW, cssH);
    }
    place(view, stage, cssW, cssH);
    place($("effect-checker"), stage, cssW, cssH);
    place(sliderSource, stage, cssW, cssH);
    place(overlaySource, stage, cssW, cssH);
    compareSlider.style.left = view.style.left;
    compareSlider.style.top = view.style.top;
    compareSlider.style.width = view.style.width;
    compareSlider.style.height = view.style.height;
    const grab = state.zoom > 1;
    sourceFrame.style.cursor = grab ? "grab" : "default";
    stage.style.cursor = grab ? "grab" : "default";
    updateCompare();
    placePivot();
    return true;
  }

  function pivotHost() {
    if (state.compareMode === "slider") return sliderSource;
    if (state.compareMode === "overlay") return overlaySource;
    return sourceView;
  }

  function placePivot() {
    const mark = $("pivot-mark");
    const show = !!media && state.motion === "rotate";
    mark.hidden = !show;
    sourceView.style.cursor = show && state.zoom <= 1 ? "crosshair" : "";
    if (!show) return;
    const host = pivotHost();
    const frame = host.parentElement;
    if (mark.parentElement !== frame) frame.appendChild(mark);
    const left = parseFloat(host.style.left);
    const top = parseFloat(host.style.top);
    const width = parseFloat(host.style.width);
    const height = parseFloat(host.style.height);
    if (![left, top, width, height].every(Number.isFinite) || width < 2) return;
    mark.style.left = `${left + width * state.pivotX}px`;
    mark.style.top = `${top + height * state.pivotY}px`;
  }

  function setPivotFromPoint(host, clientX, clientY) {
    const rect = host.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    state.pivotX = clamp((clientX - rect.left) / rect.width, 0, 1);
    state.pivotY = clamp((clientY - rect.top) / rect.height, 0, 1);
    sanitize();
    paintLabels();
    for (const el of document.querySelectorAll("[data-key='pivotX'], [data-key='pivotY']")) {
      el.value = state[el.dataset.key];
    }
    placePivot();
    save();
    kick();
  }

  function syncExports() {
    const ready = !!(lastGrid && view.width > 2);
    $("download-png").disabled = !ready;
    $("download-txt").disabled = !ready;
    $("download-html").disabled = !ready;
    recordBtn.disabled = !ready && !(recorder && recorder.state === "recording");
  }

  function phase() {
    const loop = Math.max(0.5, state.loopSeconds || 8);
    const x = clock / loop;
    return x - Math.floor(x);
  }

  function paintPlay() {
    const el = $("play-readout");
    if (!media) {
      el.textContent = "还没有画面";
      return;
    }
    if (reduced.matches) {
      el.textContent = "已按系统设置停住";
      return;
    }
    if (!playing) {
      el.textContent = "已暂停";
      return;
    }
    if (media.duration > 0) {
      const now = media.video ? media.video.currentTime || 0 : clock % media.duration;
      el.textContent = `${now.toFixed(1)} / ${media.duration.toFixed(1)} 秒`;
      return;
    }
    if (state.motion !== "none" && state.motionAmount > 0) el.textContent = `相位 ${Math.round(phase() * 100)}%`;
    else el.textContent = "静图";
  }

  function publishStatus() {
    if (!media || !lastGrid) return;
    const now = performance.now();
    const pending = statusEl.textContent.startsWith("正在");
    if (!pending && now - statusAt < 400) return;
    statusAt = now;
    refreshStatus();
  }

  function refreshStatus() {
    if (!media || !lastGrid) return;
    const kind = { image: "图片", gif: "GIF", video: "视频" }[media.kind] || "文件";
    const moving = state.motion !== "none" && state.motionAmount > 0;
    const bits = [
      media.name,
      kind,
      `${media.naturalWidth}×${media.naturalHeight}`,
      `${lastGrid.cols}×${lastGrid.rows} 字符`,
    ];
    if (media.kind === "gif" && media.frameCount > 1) bits.push(`${media.frameCount} 帧`);
    if (moving) bits.push("运动");
    if (fps) bits.push(`${fps.toFixed(0)} fps`);
    if (media.note) bits.push(media.note);
    setStatus(bits.join(" · "));
    $("media-hint").textContent = kind;
    paintPlay();
  }

  function advancing() {
    if (!media || !playing || document.hidden || !seen || reduced.matches) return false;
    if (media.duration > 0) return true;
    return state.motion !== "none" && state.motionAmount > 0;
  }

  function syncPlayback() {
    const video = media && media.video;
    if (!video) return;
    video.playbackRate = state.speed;
    if (advancing()) video.play().catch(() => {});
    else video.pause();
  }

  function drawFrame() {
    if (!media) return;
    const src = media.frameAt(clock);
    const moving = state.motion !== "none" && state.motionAmount > 0 && !reduced.matches;
    AsciiMotion.apply(src, motionCanvas, state, moving ? phase() : 0);
    if (!fitView()) return;
    const box = AsciiRender.layout(view.width, view.height, state.cols);
    lastGrid = AsciiCore.convert(motionCanvas, { ...state, cols: box.cols, rows: box.rows });
    AsciiRender.paint(view, lastGrid, state, box);
    copyInto(sourceView, motionCanvas);
    if (state.compareMode === "slider") copyInto(sliderSource, motionCanvas);
    if (state.compareMode === "overlay") copyInto(overlaySource, motionCanvas);
    syncExports();
    paintPlay();
    publishStatus();
  }

  function tick(now) {
    if (lastTick && now - lastTick < 1000 / 30 - 3) {
      raf = requestAnimationFrame(tick);
      return;
    }
    const dt = lastTick ? Math.min(0.1, (now - lastTick) / 1000) : 0;
    lastTick = now;
    if (advancing()) clock += dt * state.speed;
    try {
      drawFrame();
    } catch (err) {
      setStatus(err.message || "转换失败", true);
    }
    fpsCount += 1;
    if (!fpsStamp) fpsStamp = now;
    if (now - fpsStamp > 500) {
      fps = (fpsCount * 1000) / (now - fpsStamp);
      fpsCount = 0;
      fpsStamp = now;
      publishStatus();
    }
    if (advancing()) raf = requestAnimationFrame(tick);
    else raf = 0;
  }

  function kick() {
    if (!media) return;
    if (!raf) {
      lastTick = 0;
      raf = requestAnimationFrame(tick);
    }
  }

  function baseName() {
    const name = (media && media.name) || "ascii";
    return name.replace(/\.[^.]+$/, "") || "ascii";
  }

  function downloadBlob(blob, filename) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  function downloadText(text, filename, type) {
    downloadBlob(new Blob([text], { type }), filename);
  }

  async function loadFile(file) {
    setStatus("正在读取…");
    statusEl.classList.remove("error");
    try {
      const next = await AsciiMedia.open(file);
      if (media) media.close();
      media = next;
      clock = 0;
      state.zoom = 1;
      state.panX = 0;
      state.panY = 0;
      playing = true;
      playBtn.textContent = "暂停";
      viewRoot.classList.add("has-image");
      syncControls();
      syncPlayback();
      kick();
      if (media.note) setStatus(media.note, true);
    } catch (err) {
      setStatus(err.message || "无法读取这个文件", true);
    }
  }

  function togglePlay() {
    playing = !playing;
    playBtn.textContent = playing ? "暂停" : "播放";
    syncPlayback();
    kick();
    paintPlay();
  }

  function setZoom(next) {
    state.zoom = clamp(next, 1, 8);
    if (state.zoom === 1) {
      state.panX = 0;
      state.panY = 0;
    }
    $("zoom").value = String(state.zoom);
    $("zoom-val").textContent = `${Math.round(state.zoom * 100)}%`;
    save();
    kick();
  }

  function toggleRecord() {
    if (recorder && recorder.state === "recording") {
      recorder.stop();
      return;
    }
    if (typeof view.captureStream !== "function" || typeof MediaRecorder !== "function") {
      setStatus("这个浏览器不能录制画布", true);
      return;
    }
    const types = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
    const mime = types.find((type) => MediaRecorder.isTypeSupported(type));
    if (!mime) {
      setStatus("这个浏览器不能录 WebM", true);
      return;
    }
    const chunks = [];
    recorder = new MediaRecorder(view.captureStream(30), { mimeType: mime, videoBitsPerSecond: 6000000 });
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      downloadBlob(new Blob(chunks, { type: "video/webm" }), `${baseName()}-ascii.webm`);
      recordBtn.textContent = "录制 WebM";
      setStatus("已下载 WebM");
    };
    recorder.start();
    recordBtn.textContent = "停止并下载";
    if (!playing) togglePlay();
    else kick();
  }

  function bindPan(frame) {
    let drag = null;
    frame.addEventListener("pointerdown", (e) => {
      if (e.target === compareHandle || e.target.closest("#pivot-mark") || state.zoom <= 1) return;
      drag = { x: e.clientX, y: e.clientY, px: state.panX || 0, py: state.panY || 0, id: e.pointerId };
      frame.classList.add("is-panning");
      frame.setPointerCapture(e.pointerId);
    });
    frame.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      state.panX = drag.px + (e.clientX - drag.x);
      state.panY = drag.py + (e.clientY - drag.y);
      fitView();
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      frame.classList.remove("is-panning");
    };
    frame.addEventListener("pointerup", end);
    frame.addEventListener("pointercancel", end);
  }

  function bindPivot() {
    const mark = $("pivot-mark");
    let drag = null;
    mark.addEventListener("pointerdown", (e) => {
      if (state.motion !== "rotate") return;
      e.preventDefault();
      e.stopPropagation();
      drag = e.pointerId;
      mark.setPointerCapture(e.pointerId);
      setPivotFromPoint(pivotHost(), e.clientX, e.clientY);
    });
    mark.addEventListener("pointermove", (e) => {
      if (drag !== e.pointerId) return;
      setPivotFromPoint(pivotHost(), e.clientX, e.clientY);
    });
    const end = (e) => {
      if (drag !== e.pointerId) return;
      drag = null;
    };
    mark.addEventListener("pointerup", end);
    mark.addEventListener("pointercancel", end);
    sourceView.addEventListener("pointerdown", (e) => {
      if (state.motion !== "rotate" || state.zoom > 1) return;
      setPivotFromPoint(sourceView, e.clientX, e.clientY);
    });
  }

  document.addEventListener("input", (e) => {
    const el = e.target;
    const key = el.dataset && el.dataset.key;
    if (!key) return;
    state[key] = el.type === "checkbox" ? el.checked : NUMERIC.has(key) ? Number(el.value) : el.value;
    sanitize();
    for (const other of document.querySelectorAll(`[data-key="${key}"]`)) {
      if (other.type === "checkbox") other.checked = !!state[key];
      else other.value = state[key];
    }
    paintLabels();
    syncVisibility();
    if (key === "overlayOpacity") updateCompare();
    save();
    syncPlayback();
    kick();
  });

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (btn.dataset.lock) {
      state.lock = btn.dataset.lock;
      commit();
      return;
    }
    if (btn.dataset.charset) {
      state.charset = btn.dataset.charset;
      commit();
      return;
    }
    if (btn.dataset.color) {
      state.colorMode = btn.dataset.color;
      commit();
      return;
    }
    if (btn.dataset.sample) {
      state.sample = btn.dataset.sample;
      commit();
      return;
    }
    if (btn.dataset.dither) {
      state.dither = btn.dataset.dither;
      commit();
      return;
    }
    if (btn.dataset.motion) {
      state.motion = btn.dataset.motion;
      commit();
      return;
    }
    if (btn.dataset.compare) {
      state.compareMode = btn.dataset.compare;
      commit();
    }
  });

  $("pick").addEventListener("click", () => fileInput.click());
  $("replace").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = "";
    if (file) loadFile(file);
  });

  $("zoom-in").addEventListener("click", () => setZoom(state.zoom * 1.15));
  $("zoom-out").addEventListener("click", () => setZoom(state.zoom / 1.15));
  $("zoom-fit").addEventListener("click", () => setZoom(1));
  $("zoom").addEventListener("input", () => setZoom(Number($("zoom").value)));

  $("compare").addEventListener(
    "wheel",
    (e) => {
      if (!media || e.target.closest("input, textarea, select, button")) return;
      e.preventDefault();
      setZoom(state.zoom * (e.deltaY < 0 ? 1.06 : 1 / 1.06));
    },
    { passive: false },
  );

  compareHandle.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    e.preventDefault();
    compareHandle.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const rect = compareSlider.getBoundingClientRect();
      state.sliderPos = clamp((ev.clientX - rect.left) / rect.width, 0, 1);
      updateCompare();
      save();
    };
    const up = () => {
      compareHandle.removeEventListener("pointermove", move);
      compareHandle.removeEventListener("pointerup", up);
    };
    move(e);
    compareHandle.addEventListener("pointermove", move);
    compareHandle.addEventListener("pointerup", up);
  });

  bindPan(sourceFrame);
  bindPan(stage);
  bindPivot();

  playBtn.addEventListener("click", togglePlay);
  $("reset-adjust").addEventListener("click", () => {
    for (const key of ADJUST_KEYS) state[key] = DEFAULTS[key];
    commit();
  });
  $("preset-reset").addEventListener("click", () => {
    Object.assign(state, DEFAULTS);
    state.panX = 0;
    state.panY = 0;
    commit();
  });
  $("preset-export").addEventListener("click", () => {
    const settings = {};
    for (const key of PERSIST_KEYS) settings[key] = state[key];
    downloadText(JSON.stringify({ version: 1, settings }, null, 2), "ascii-ize-settings.json", "application/json");
  });
  $("preset-import").addEventListener("click", () => presetFile.click());
  presetFile.addEventListener("change", async () => {
    const file = presetFile.files && presetFile.files[0];
    presetFile.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const src = data.settings || data;
      for (const key of PERSIST_KEYS) if (key in src) state[key] = src[key];
      commit();
      setStatus("已导入预设");
    } catch {
      setStatus("这个 JSON 读不了", true);
    }
  });

  $("download-png").addEventListener("click", () => {
    if (!lastGrid) return;
    const sheet = document.createElement("canvas");
    const box = AsciiRender.exportBox(lastGrid.cols, lastGrid.rows);
    sheet.width = box.width;
    sheet.height = box.height;
    AsciiRender.paint(sheet, lastGrid, state, box);
    sheet.toBlob((blob) => {
      if (blob) downloadBlob(blob, `${baseName()}-ascii.png`);
    }, "image/png");
  });
  $("download-txt").addEventListener("click", () => {
    if (!lastGrid) return;
    downloadText(AsciiCore.toText(lastGrid), `${baseName()}-ascii.txt`, "text/plain;charset=utf-8");
  });
  $("download-html").addEventListener("click", () => {
    if (!lastGrid) return;
    downloadText(AsciiCore.toHtml(lastGrid), `${baseName()}-ascii.html`, "text/html;charset=utf-8");
  });
  recordBtn.addEventListener("click", toggleRecord);
  $("shortcuts-btn").addEventListener("click", () => shortcuts.showModal());

  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => {
    if (!e.dataTransfer) return;
    e.preventDefault();
    dragDepth += 1;
    document.body.classList.add("dragging");
  });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("dragleave", () => {
    dragDepth -= 1;
    if (dragDepth <= 0) {
      dragDepth = 0;
      document.body.classList.remove("dragging");
    }
  });
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove("dragging");
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) loadFile(file);
  });
  window.addEventListener("paste", (e) => {
    const files = e.clipboardData && e.clipboardData.files;
    if (files && files[0]) {
      e.preventDefault();
      loadFile(files[0]);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (!window.AsciiizeSplash || !AsciiizeSplash.done) return;
    const tag = document.activeElement && document.activeElement.tagName;
    const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    if ((e.key === "?" || (e.shiftKey && e.key === "/")) && !typing) shortcuts.showModal();
    if (e.code === "Space" && !typing) {
      e.preventDefault();
      togglePlay();
    }
  });

  new ResizeObserver(() => kick()).observe(stage);
  new IntersectionObserver(([entry]) => {
    seen = !!entry && entry.isIntersecting;
    syncPlayback();
    kick();
  }).observe(viewRoot);
  document.addEventListener("visibilitychange", () => {
    syncPlayback();
    kick();
  });
  reduced.addEventListener("change", () => {
    syncPlayback();
    paintPlay();
    kick();
  });
  document.fonts.addEventListener("loadingdone", () => kick());

  state.panX = 0;
  state.panY = 0;
  loadStore();
  syncControls();
  window.asciiizeLoad = loadFile;

  AsciiizeSplash.start(() => {
    requestAnimationFrame(() => kick());
  });
  AsciiRender.ready().then(() => kick());
})();
