



# ascii-ize

把图片、GIF 或视频变成字符画。计算在浏览器里完成，不需要后端。
<img width="800" height="364" alt="20261217_150403-ezgif com-video-to-gif-converter" src="https://github.com/user-attachments/assets/b6856682-8d7b-4f0d-b7de-eaaaa39d4030" />

直接打开 `index.html`。字体来自和 pixelize 相同的在线字体；离线时会退回系统等宽字体。

## 文件

| 文件 | 作用 |
| --- | --- |
| `index.html` / `style.css` | 开屏、左右对比和侧栏，壳与 pixelize 一致 |
| `ASCII-ize.ico` | 页面图标 |
| `splash.js` | 开屏字符格：光标推开，点击或 8 秒后进入 |
| `app.js` | 交互、播放、缩放、预设、导出 |
| `media.js` | 静图、GIF 逐帧、视频抽帧 |
| `motion.js` | 采样前的推拉、旋转、漂移、呼吸 |
| `core.js` | 取样、字符、抖动、边缘、三种上色 |
| `render.js` | 按色分行排字，再叠辉光 |


## 导出

- PNG：按当前字符重画，每个字大约 24 像素宽，打开就能看清字形。预览画布不再直接拿来当下载图。
- TXT：纯字符
- HTML：带颜色的字符，页面居中，字距和预览同一套（零宽空格、行高 1.08、JetBrains Mono）
- WebM：只录右侧效果画布

参数存在本机，也可以导出 JSON。JSON 里没有图片。

## 从哪来

界面和开屏对齐参考里的 pixelize。排字、色调分批和辉光对齐参考里的土星 / 银河字符画。字符种类、中值取样、抖动强度和 GIF 按帧，取自 Chafa 与 ascii-image-converter 里适合在网页里实时跑的那一部分。
