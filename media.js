/* ascii-ize — stills, GIF frames, and video as one current canvas */
(() => {
  function fitSize(w, h, maxEdge = 1280) {
    const edge = Math.max(w, h, 1);
    const s = Math.min(1, maxEdge / edge);
    return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
  }

  function canvasFromSource(source, maxEdge) {
    const [w, h] = fitSize(source.width || source.videoWidth || source.displayWidth, source.height || source.videoHeight || source.displayHeight, maxEdge);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, w, h);
    return canvas;
  }

  function stillSession(canvas, file, kind) {
    return {
      kind,
      name: file.name || "image",
      naturalWidth: canvas.width,
      naturalHeight: canvas.height,
      duration: 0,
      frameCount: 1,
      fps: 0,
      frameAt() {
        return canvas;
      },
      close() {},
    };
  }

  async function openStill(file) {
    const bitmap = await createImageBitmap(file);
    const canvas = canvasFromSource(bitmap, 1600);
    bitmap.close();
    return stillSession(canvas, file, "image");
  }

  async function openGif(file) {
    if (typeof ImageDecoder !== "function") {
      const session = await openStill(file);
      session.kind = "gif";
      session.note = "这个浏览器只能显示 GIF 的第一帧";
      return session;
    }
    const data = await file.arrayBuffer();
    const decoder = new ImageDecoder({ data, type: "image/gif" });
    try {
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      const total = track.frameCount || 1;
      if (!track.animated || total <= 1) {
        const { image } = await decoder.decode({ frameIndex: 0 });
        const canvas = canvasFromSource(image, 1600);
        image.close();
        const session = stillSession(canvas, file, "gif");
        return session;
      }
      const step = total > 240 ? Math.ceil(total / 240) : 1;
      const frames = [];
      let acc = 0;
      let naturalW = 0;
      let naturalH = 0;
      for (let i = 0; i < total; i += step) {
        const { image } = await decoder.decode({ frameIndex: i });
        if (!naturalW) {
          naturalW = image.displayWidth || image.codedWidth;
          naturalH = image.displayHeight || image.codedHeight;
        }
        const canvas = canvasFromSource(image, 1280);
        let dur = (image.duration || 0) / 1e6;
        if (!dur || dur < 0.005) dur = 0.1;
        acc += dur * step;
        image.close();
        frames.push({ canvas, end: acc });
      }
      return {
        kind: "gif",
        name: file.name || "animation.gif",
        naturalWidth: naturalW || frames[0].canvas.width,
        naturalHeight: naturalH || frames[0].canvas.height,
        duration: acc,
        frameCount: frames.length,
        fps: frames.length / acc,
        frameAt(t) {
          const x = ((t % acc) + acc) % acc;
          for (const frame of frames) if (x < frame.end) return frame.canvas;
          return frames[frames.length - 1].canvas;
        },
        close() {},
      };
    } finally {
      try {
        decoder.close();
      } catch {
        /* already closed */
      }
    }
  }

  function openVideo(file) {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.src = url;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.loop = true;
    video.preload = "auto";
    video.setAttribute("playsinline", "");
    return new Promise((resolve, reject) => {
      const fail = () => {
        URL.revokeObjectURL(url);
        reject(new Error("无法读取这段视频"));
      };
      video.addEventListener("error", fail, { once: true });
      video.addEventListener(
        "loadeddata",
        () => {
          const nw = video.videoWidth;
          const nh = video.videoHeight;
          if (!nw || !nh) {
            fail();
            return;
          }
          const [w, h] = fitSize(nw, nh, 1280);
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          const paint = () => {
            if (video.readyState >= 2) ctx.drawImage(video, 0, 0, w, h);
            return canvas;
          };
          paint();
          resolve({
            kind: "video",
            name: file.name || "video",
            naturalWidth: nw,
            naturalHeight: nh,
            duration: Number.isFinite(video.duration) ? video.duration : 0,
            frameCount: 0,
            fps: 0,
            video,
            frameAt() {
              return paint();
            },
            close() {
              video.pause();
              video.removeAttribute("src");
              video.load();
              URL.revokeObjectURL(url);
            },
          });
        },
        { once: true },
      );
    });
  }

  function isVideo(file) {
    if (file.type.startsWith("video/")) return true;
    return /\.(mp4|webm|mov|m4v)$/i.test(file.name || "");
  }

  function isGif(file) {
    if (file.type === "image/gif") return true;
    return /\.gif$/i.test(file.name || "");
  }

  async function open(file) {
    if (!file) throw new Error("没有文件");
    if (isVideo(file)) return openVideo(file);
    if (isGif(file)) return openGif(file);
    if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|bmp|avif)$/i.test(file.name || "")) {
      return openStill(file);
    }
    throw new Error("请放入图片、GIF 或视频");
  }

  window.AsciiMedia = { open };
})();
