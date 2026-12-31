<div align="center">
<img src="frontend/src/assets/icon.png?v=84f09d88" width="96" alt="PicPress Media Logo" />

# PicPress Media

**本地图片处理 · 视频压缩桌面工具 / Local Image & Video Desktop App**

[![License: MIT + Commons Clause](https://img.shields.io/badge/License-MIT%20+%20Commons%20Clause-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey)](#下载--download)
[![Go](https://img.shields.io/badge/Go-1.27+-00ADD8?logo=go)](https://go.dev)
[![Vue](https://img.shields.io/badge/Vue-3-42b883?logo=vue.js)](https://vuejs.org)
[![Electron](https://img.shields.io/badge/Electron-44-47848F?logo=electron)](https://www.electronjs.org)

[中文](#中文) · [English](#english)

</div>

---

## 中文

### 简介

PicPress Media 是一款开源的跨平台桌面应用，基于 **Electron + Vue 3 + Go** 构建，面向需要快速整理上传素材的用户。

- 图片支持单张编辑与批量压缩
- 视频支持单文件压缩，ffmpeg 已内置无需额外安装
- 所有处理均在本地完成，文件不会上传到外部服务
- 支持 macOS、Windows、Linux 三平台

版本更新说明见 [版本更新日志](release-notes/README.md)。

### 功能特性

| 功能 | 说明 |
|------|------|
| 📐 单图处理 | 自由裁剪 / 比例锁定（1:1 · 4:3 · 16:9 · 9:16）/ 自定义像素尺寸 |
| 📦 批量图片 | 多图上传，统一压缩参数后批量导出 ZIP |
| 📉 图片压缩 | 质量滑块 + 目标体积（KB）控制，自动降低质量以满足大小限制 |
| 🎬 单视频压缩 | 单文件最大 10 GB；质量、目标体积、视频码率三种模式；支持分辨率、帧率、音轨及 MP4 / MOV / WebM 输出 |
| 🔄 格式转换 | 图片支持 JPG · PNG · WebP · AVIF |
| ↻ 旋转 / 翻转 | 单图支持顺 / 逆时针 90° 旋转、水平 / 垂直翻转；裁剪与变换由前端按原图分辨率导出，所见即所得 |
| 🌙 深色模式 | 跟随系统或手动选择浅色、深色，偏好持久化 |
| 🌐 界面语言 | 中文 / English 即时切换，首次跟随系统语言，记住手动选择 |
| 📦 ffmpeg 内置 | 安装包内已包含 ffmpeg，无需系统单独安装 |

### 下载 / Download

前往 [Releases](https://github.com/Geniuskkk/PicPress-Media/releases/latest) 页面下载对应平台安装包：

| 平台 | 安装包格式 |
|------|-----------|
| macOS (Apple Silicon arm64) | `.dmg` / `.zip` |
| Windows | `Setup.exe`（Squirrel）|
| Linux | `.deb` / `.rpm` |

### 快速开始

点击右上角的 **设置** 齿轮，或按下 `⌘ ,`（macOS）或 `Ctrl ,`（Windows / Linux），即可选择语言、外观和导入文件夹时是否询问展示方式。语言和外观默认跟随系统，修改即时生效并保存在本机。

桌面应用默认每天首次启动时向 GitHub 查询一次最新正式版。可在 **设置 → 软件更新** 关闭自动检查或手动检查。更新请求不包含媒体文件。齿轮上的红点表示有新版本，跳过的版本仍可通过手动检查查看。

选择 **下载更新** 后指定保存位置，可关闭设置继续工作。下载完成并通过 SHA-256 校验后，点击 **打开安装包** 自行安装。没有匹配的可校验安装包时，请点击 **查看发布页面**。

**macOS：** 打开 `.dmg`，将应用拖入 `Applications` 文件夹，双击启动即可。

> 首次打开若提示「无法验证开发者」，请前往「系统设置 → 隐私与安全性」点击「仍要打开」。
> 若提示文件已损坏，打开终端输入 xattr -cr /Applications/"PicPress Media.app"

**Windows：** 运行 `Setup.exe`，安装完成后从开始菜单启动。旧 NSIS 安装请先卸载，Squirrel 不会接管旧安装目录。

**Linux：** Ubuntu/Debian 使用 `sudo apt install ./picpress-media*.deb`，Fedora 使用 `sudo dnf install ./picpress-media*.rpm`，包管理器会安装 libvips 等运行依赖。

### 单图水印

在 **单图处理 → 水印** 中选择预设或导入 PNG、JPG、WebP 标志。拖动水印调整位置，使用蓝色手柄旋转和缩放。切回 **基础设置** 可继续裁剪。证件预设中的 `[date]` 会在导出时替换为当天日期。

选择 **添加水印** 可叠加多个图层。**保存模板** 会把所有图层和标志保存在本机，在 **查看全部** 中可以管理模板。每张新图片默认关闭水印，开启时会恢复上次设置。**下载** 自动应用最新编辑。

开启 **仅添加水印** 后，**导出格式** 默认 **跟随原图**，也可手动选择 JPG、PNG、WebP 或 AVIF。应用会记住上次选择。原格式不支持导出时，跟随原图会改用 PNG 并显示提示。

导出保留裁剪、旋转和翻转，按裁剪区域的原始像素尺寸输出，移除 EXIF 信息，不限制文件体积。PNG 和 WebP 使用无损编码，JPG 和 AVIF 使用最高质量编码，文件可能变大。JPG 的透明区域会填充为白色。关闭此选项可恢复常规导出设置。

### 视频使用

选择或拖入单个视频（最大 10 GB，1 GB = 1,000,000,000 字节），等待读取源信息后调整参数：

- **质量模式**：默认均衡质量，也可选择较小体积、更清晰或调整滑块。
- **目标体积模式**：按 MB 设置上限；编码后校验实际大小，最多再尝试两次。仍未达到时会明确提示，结果仍可保存；不会自动降低分辨率或帧率。
- **码率模式**：设置 0.1–100 Mbps 的视频平均码率，预计体积包含所选音频码率，实际大小可能不同。
- **画面与音频**：保留原始尺寸或按比例缩小至预设/自定义尺寸；保留原始帧率或降至 24/25/30/50/60 fps；保留一条音轨或静音，音频码率可自动选择或手动设置。
- **输出**：MP4 和 MOV 使用 H.264/AAC，WebM 使用 VP9/Opus；支持快速、标准和较慢编码。常见 PQ/HLG HDR 会转换为 SDR；不支持的 HDR（包括 Dolby Vision）会阻止处理并提示。

压缩时可以切换应用页面，或最小化/隐藏窗口；进度、参数及结果保留在当前会话。保存时使用系统对话框，可取消；重新处理失败或取消时保留上一份成功结果。字幕和未选音轨不会保留。部分源格式无法预览时仍可尝试压缩。

桌面端直接读取本地文件，预览与保存均采用流式文件访问。退出后不恢复未完成任务，请先保存需要保留的结果。

### 技术架构

```
Electron 主进程
  ├── 启动 Go sidecar（内嵌后端，监听随机本地端口）
  ├── 注入 ffmpeg/ffprobe 路径给 Go 进程
  └── 创建窗口加载 Vue 3 前端

Go sidecar（HTTP API）
  ├── /api/process    — 单张图片处理（bimg/libvips）
  ├── /api/batch      — 批量图片处理
  └── /api/video/*    — 视频信息、异步任务、进度和流式预览/导出（bundled ffmpeg）
```

- **macOS 窗口行为**：点击红叉仅隐藏窗口，程序保留在 Dock，视频任务继续；点击 Dock 图标恢复。`Cmd+Q` 时如有视频任务，会询问继续处理或取消任务并退出。退出后临时结果会清理，已保存文件保留。

### REST API

应用运行时会在本地随机端口提供 HTTP API，可被脚本或第三方工具调用（端口见启动日志）。

#### 健康检查

```http
GET /api/health
```

```json
{"status":"ok","version":"(devel)"}
```

#### 处理单张图片

```http
POST /api/process
Content-Type: multipart/form-data
```

| 参数 | 类型 | 说明 |
|------|------|------|
| `file` | File | 图片文件，必填 |
| `crop_x` / `crop_y` | int | 裁剪起点坐标 |
| `crop_w` / `crop_h` | int | 裁剪宽高 |
| `rotate` | int | 旋转角度：0 / 90 / 180 / 270 |
| `flip_h` / `flip_v` | `1` | 水平 / 垂直翻转 |
| `output_width` / `output_height` | int | 输出尺寸，0 表示不缩放 |
| `format` | string | `jpg` / `png` / `webp` / `avif` |
| `quality` | int | 质量 1-100 |
| `max_size_kb` | int | 目标体积上限（KB，0=不限）|

返回值为处理后的图片二进制。

#### 批量处理图片

```http
POST /api/batch
Content-Type: multipart/form-data
```

参数同单张图片处理，`files` 字段可传多个文件，返回 `application/zip`。
每个文件最大 50 MB，单次最多 100 个文件；失败文件会记录在 ZIP 内的 `_errors.txt` 中。

#### 视频任务 API

桌面端的视频 API 要求会话 Bearer token；脚本集成可独立运行 `go run .`（默认不设置 token），或自行配置 `PIC_PRESS_API_TOKEN`。受控本地路径注册仅供 Electron 主进程使用，不对第三方开放。

1. `POST /api/video/inputs`：以 multipart 的 `file` 字段流式导入，返回 `id`、源信息和预览地址。
2. `POST /api/video/jobs`：提交下面的 JSON，返回任务 ID。
3. `GET /api/video/jobs/{id}`：读取状态、阶段、进度、尝试次数及结果；`POST /api/video/jobs/{id}/cancel` 取消。
4. `GET /api/video/jobs/{id}/file`：流式下载成功结果。预览地址支持 HTTP Range。
5. `DELETE /api/video/jobs/{id}`，再 `DELETE /api/video/inputs/{id}`：释放文件和会话引用。

```json
{
  "inputId": "<id from inputs>",
  "params": {
    "mode": "quality", "format": "mp4", "quality": 72,
    "maxSizeMB": 20, "bitrateMbps": 2,
    "width": 0, "height": 0, "fps": 0,
    "speed": "standard", "mute": false,
    "audioBitrateK": 0, "audioTrack": -1
  }
}
```

`mode` 为 `quality` / `size` / `bitrate`；`width`、`height` 同为 0 表示保持原尺寸，否则作为保持比例、不放大的边界；`fps: 0` 保留源帧率；`audioBitrateK: 0` 自动选择音频码率，`audioTrack: -1` 选择默认音轨（无默认时用第一条）。输出结果的 `metTarget` 表明实际大小是否满足目标，不能仅凭任务成功判断体积达标。

旧版 `POST /api/video/process` 继续接受 multipart 的 `file`、`format`、`quality`、`max_size_mb` 并流式返回文件。`max_size_mb` 可为小数，单位为十进制 MB；目标不保证一定可达，需严格检查时使用任务 API。

### 从源码构建

**本地依赖：**

- Go 1.27.2+
- Node.js 24 LTS (24.20+)
- libvips（macOS: `brew install vips`，Ubuntu: `apt install libvips-dev`）
- macOS 开发和打包需要 Xcode 命令行工具，并执行 `brew install dylibbundler x264 libvpx opus dav1d zimg zvbi xz gettext libpng`。

- Linux 构建依赖请参见 [Ubuntu 和 Fedora 安装命令](.github/actions/ffmpeg-linux/action.yml)。Windows 需要系统自带的 `curl.exe`、`tar.exe` 和 [UCRT64 依赖](.github/workflows/release.yml)。

开发与打包使用相同来源的 FFmpeg 和 FFprobe。macOS、Linux 从 [FFmpeg 上游源码](https://ffmpeg.org/releases/) 编译，Windows 使用 [gyan.dev 的 x64 构建](https://www.gyan.dev/ffmpeg/builds/)。下载时校验仓库中固定的 SHA-256。首次准备工具需要联网，安装后的应用可离线使用。

```bash
git clone https://github.com/Geniuskkk/PicPress-Media.git
cd PicPress-Media

# 安装 Node 依赖
npm ci

# 单独运行 Go 视频测试前准备工具，开发启动和打包时会自动准备
npm run build:media

# 编译 Go sidecar（产物在 sidecar-bin/picpress）
npm run build:go

# 开发模式启动（Electron + HMR）
npm run dev

# 打包当前平台安装包（产物在 out/make/）
npm run dist
```

**分平台打包：**

```bash
npm run dist:mac    # macOS DMG + ZIP
npm run dist:win    # Windows Squirrel
npm run dist:linux  # DEB + RPM
```

> 注意：macOS 和 Windows 安装包必须分别在对应系统上构建（CGO 依赖 libvips 不支持交叉编译）。支持 macOS arm64、Windows x64 和 Linux x64。Forge 在制作安装包前会检查工具架构、版本和重复文件，并实际测试转码与 HDR 转换。

### Forge 开发与验证

依赖统一由根目录管理。`npm start`、`npm run package`、`npm run make` 会自动编译 Go sidecar；构建必须在与目标匹配的平台和架构执行。

| 目录 | 用途 |
| --- | --- |
| [frontend/src/](frontend/src/) | Vue 页面在 `views/`，功能代码在 `features/`，共用控件在 `components/` |
| [electron/](electron/)、[shared/](shared/) | Electron 主进程、预加载脚本和跨进程共享类型 |
| [internal/](internal/) | Go 图片处理、视频任务及其测试 |
| [config/](config/)、[build/](build/)、[scripts/](scripts/) | Vite 配置、打包资源、构建脚本和 Forge 钩子 |
| [tests/](tests/) | Node 测试、Playwright 浏览器测试和桌面冒烟测试 |

```bash
npm run typecheck
npm run build:web
go test ./...
npm run test:node  # tests/node/，含打包和更新逻辑
npx playwright install chromium
npm test           # tests/e2e/
npm run make
npm run smoke:package
npm run smoke:electron
npm run smoke:video # 真实视频任务、保存取消、10 GB 边界及退出清理
```

`package` 输出应用目录，`make` 输出 `out/make/` 下的安装包。独立浏览器开发可使用 `go run .` 和 `npm run dev:web`。

应用图标资源已提交到仓库。修改 `build/icon-source.png` 后，安装 ImageMagick 并执行 `npm run build:icons`，统一生成 PNG、ICO、ICNS 和前端图标。普通构建无需 ImageMagick。

TypeScript 暂固定 6.0.3，因为 vue-tsc 3.4.5 不能调用 TypeScript 7 的内部编译器入口。另见 [Forge 迁移记录](docs/MIGRATION.md) 和 [界面设计规范](docs/DESIGN_NOTES.md)。

### 参与贡献

欢迎提交 Issue 和 Pull Request。

1. Fork 本仓库
2. 创建功能分支：`git checkout -b feat/my-feature`
3. 提交变更：`git commit -m 'feat: add my feature'`
4. 推送分支：`git push origin feat/my-feature`
5. 发起 Pull Request

---

## English

### Overview

PicPress Media is an open-source cross-platform desktop application built with **Electron + Vue 3 + Go**. It handles image processing and single-video compression entirely on your machine — nothing is uploaded to external services.

For version-specific changes, see [Release notes](release-notes/README.md).

### Features

| Feature | Description |
|---------|-------------|
| 📐 Single Image | Free crop, aspect ratio lock, custom output size |
| 📦 Batch Images | Compress multiple images with shared settings, download as ZIP |
| 📉 Image Compression | Quality slider plus target size in KB |
| 🎬 Single Video Compression | Up to 10 GB per file; quality, target size or video bitrate modes, resolution, frame rate, audio tracks, and MP4 / MOV / WebM output |
| 🔄 Format Convert | JPG / PNG / WebP / AVIF for images |
| ↻ Rotate / Flip | 90° clockwise/counter-clockwise rotation plus horizontal/vertical flip; crop and transforms are exported by the frontend at source resolution for WYSIWYG results |
| 🌙 Dark Mode | Follow the system or save a light or dark appearance |
| 🌐 Interface Language | Switch instantly between Chinese and English; follows the system language initially and remembers your choice |
| 📦 Bundled ffmpeg | ffmpeg is included in the installer — no separate install needed |

### Download

Get the latest build from [Releases](https://github.com/Geniuskkk/PicPress-Media/releases/latest):

| Platform | Format |
|----------|--------|
| macOS (Apple Silicon arm64) | `.dmg` / `.zip` |
| Windows | `Setup.exe` (Squirrel) |
| Linux | `.deb` / `.rpm` |

### Quick Start

Open **Settings** with the gear in the top-right corner, `⌘ ,` on macOS, or `Ctrl ,` on Windows and Linux. Choose a language and appearance or change the folder import prompt. Language and appearance follow the system by default. Changes apply immediately and are saved locally.

The desktop app checks GitHub for the latest stable release on the first launch each day. Use **Settings → Software updates** to disable automatic checks or check manually. No media files are sent. A red dot on the gear indicates an available update. Manual checks also show skipped versions.

Choose **Download update** and a save location. You can close Settings during the download. Once the SHA-256 check succeeds, choose **Open installer** to install it yourself. If no matching verifiable installer is available, choose **View release**.

**macOS:** Open the `.dmg`, drag the app to `Applications`, and double-click to launch.

> If macOS shows "unidentified developer", go to **System Settings → Privacy & Security** and click **Open Anyway**.

**Windows:** Run `Setup.exe`. Uninstall an older NSIS installation first; Squirrel uses its own installation directory.

**Linux:** Install the DEB with `sudo apt install ./picpress-media*.deb`, or the RPM on Fedora with `sudo dnf install ./picpress-media*.rpm`. The package manager installs libvips and other runtime dependencies.

### Watermarks

Under **Image → Watermark**, choose a preset or import a PNG, JPG or WebP logo. Drag the watermark to move it and use the blue handles to rotate or resize it. Switch to **Basic settings** to adjust the crop. The ID protection preset replaces `[date]` with the current date at export.

Use **Add layer** to combine marks. **Save template** stores all layers and logos locally. Manage templates under **View all**. Each new image starts with watermarking off. Enabling it restores your last settings. **Download** applies your latest edits.

With **Watermark only** enabled, **Export format** defaults to **Match original**. You can also choose JPG, PNG, WebP or AVIF. The app remembers your last choice. If the original format is unavailable for export, **Match original** uses PNG and shows a notice.

The export keeps rotations, flips and the crop’s original pixel dimensions, removes EXIF metadata and ignores file size targets. PNG and WebP use lossless encoding. JPG and AVIF use maximum quality. Files may grow larger. JPG fills transparent areas with white. Turn this option off to restore your regular export settings.

### Using Video Compression

Choose or drop one video up to 10 GB (1 GB = 1,000,000,000 bytes), then adjust the settings after its metadata loads:

- **Quality**: use the balanced default, smaller/clearer presets, or the quality slider.
- **Target size**: enter a limit in decimal MB. Actual output size is checked, with up to two additional attempts. An unmet target is clearly marked and remains savable; resolution and frame rate are never reduced automatically.
- **Video bitrate**: set an average video bitrate from 0.1–100 Mbps. The estimate includes audio; actual file size may vary.
- **Picture and audio**: keep the source dimensions or downscale proportionally to a preset/custom size; keep the original frame rate or reduce it to 24/25/30/50/60 fps; retain one audio track or mute it, with automatic or manual audio bitrate.
- **Output**: MP4 and MOV use H.264/AAC and WebM uses VP9/Opus. Choose fast, standard or slow encoding. Common PQ/HLG HDR is converted to SDR; unsupported HDR, including Dolby Vision, blocks processing with an explanation.

Tasks continue while navigating within the app or minimizing/hiding its window. Progress, settings and results remain available during the session. Export uses the system save dialog and can be canceled. Failed or canceled reruns preserve the previous successful result. Subtitles and unselected audio tracks are dropped. An unavailable source preview does not prevent compression.

The desktop app reads local files directly and streams previews and saved output. Tasks do not resume after quitting; save any results you want to keep first.

### Architecture

```
Electron main process
  ├── Spawns Go sidecar (listens on a random local port)
  ├── Injects ffmpeg/ffprobe paths into Go process env
  └── Opens BrowserWindow loading the Vue 3 frontend

Go sidecar (HTTP API)
  ├── /api/process          — Single image processing (bimg/libvips)
  ├── /api/batch            — Batch image processing
  └── /api/video/*          — Video inputs, async jobs, progress, streamed preview/export (bundled ffmpeg)
```

- **macOS window behaviour**: Clicking ✕ hides the window while video tasks continue. Click the Dock icon to restore. With an active video task, `Cmd+Q` asks whether to keep working or cancel and quit. Quitting clears temporary results and preserves saved files.

### REST API

The app exposes a local HTTP API on a random port (shown in the startup log).

#### Health Check

```http
GET /api/health
```

#### Process a Single Image

```http
POST /api/process
Content-Type: multipart/form-data
```

| Parameter | Type | Description |
|-----------|------|-------------|
| `file` | File | Image file, required |
| `crop_x` / `crop_y` | int | Crop origin |
| `crop_w` / `crop_h` | int | Crop width and height |
| `rotate` | int | Rotation: 0 / 90 / 180 / 270 |
| `flip_h` / `flip_v` | `1` | Horizontal / vertical flip |
| `output_width` / `output_height` | int | Output size, 0 = disabled |
| `format` | string | `jpg` / `png` / `webp` / `avif` |
| `quality` | int | Quality 1–100 |
| `max_size_kb` | int | Target size limit in KB |

#### Batch Images

```http
POST /api/batch
Content-Type: multipart/form-data
```

Send multiple files in the `files` field. Response is a ZIP archive.

#### Video Job API

The desktop video API requires its session Bearer token. For scripts, run `go run .` independently (no token by default), or configure `PIC_PRESS_API_TOKEN`. Local-path registration is reserved for the Electron main process.

1. `POST /api/video/inputs`: stream multipart field `file`; receive an input ID, metadata and a preview URL.
2. `POST /api/video/jobs`: submit `{ "inputId": "<id>", "params": ... }` using the complete parameter example in the Chinese API section above.
3. `GET /api/video/jobs/{id}`: read state, stage, progress, attempts and result. `POST /api/video/jobs/{id}/cancel` cancels a task.
4. `GET /api/video/jobs/{id}/file`: stream the finished file. Preview URLs support HTTP Range.
5. `DELETE /api/video/jobs/{id}`, then `DELETE /api/video/inputs/{id}`: release session files and references.

Modes are `quality`, `size`, and `bitrate`. A zero width/height pair keeps source dimensions; other dimensions define a proportional downscale bounding box. `fps: 0` keeps the source frame rate. `audioBitrateK: 0` selects audio bitrate automatically. `audioTrack: -1` selects the default track, falling back to the first. Check result `metTarget` to verify the actual size limit rather than relying on successful task completion.

The legacy `POST /api/video/process` still accepts multipart `file`, `format`, `quality`, and `max_size_mb`, and streams the output. `max_size_mb` accepts decimal MB. Targets may be unattainable; use the job API when you need an explicit size verification result.

### Build from Source

**Prerequisites:**

- Go 1.27.2+
- Node.js 24 LTS (24.20+)
- libvips (macOS: `brew install vips`, Ubuntu: `apt install libvips-dev`)
- macOS development and packaging require Xcode Command Line Tools and `brew install dylibbundler x264 libvpx opus dav1d zimg zvbi xz gettext libpng`.

- On Linux, install the [Ubuntu or Fedora build dependencies](.github/actions/ffmpeg-linux/action.yml). Windows needs the system `curl.exe` and `tar.exe` plus [UCRT64 dependencies](.github/workflows/release.yml).

Development and packaging use the same FFmpeg and FFprobe sources. macOS and Linux compile [upstream FFmpeg](https://ffmpeg.org/releases/). Windows downloads the [gyan.dev x64 build](https://www.gyan.dev/ffmpeg/builds/). The build checks downloads against pinned SHA-256 digests. Initial setup needs network access. Installed applications work offline.

```bash
git clone https://github.com/Geniuskkk/PicPress-Media.git
cd PicPress-Media

npm ci
npm run build:media # before standalone Go video tests. Dev and package handle this automatically
npm run build:go   # compile Go sidecar → sidecar-bin/picpress
npm run dev        # Forge builds the sidecar and launches Electron with HMR
npm run dist       # package for the current platform
```

**Platform-specific packages:**

```bash
npm run dist:mac    # macOS DMG + ZIP
npm run dist:win    # Windows Squirrel
npm run dist:linux  # DEB + RPM
```

> macOS and Windows packages must be built on their respective OS due to CGO (libvips). Supported targets are macOS arm64, Windows x64 and Linux x64. Before making installers, Forge checks tool architectures, versions and duplicates, then tests encoding and HDR conversion.

### Development and tests

The [renderer](frontend/README.md) groups feature code under `frontend/src/features/`. The three Vite configurations live in `config/`. Build scripts and Forge hooks live in `scripts/`. See the [UI guidelines](docs/DESIGN_NOTES.md) and [Forge migration notes](docs/MIGRATION.md).

Run `npm run test:node` for packaging and update tests in `tests/node/`. Install Chromium with `npx playwright install chromium` before running `npm test` for `tests/e2e/`. The `smoke:*` commands run the desktop checks in `tests/smoke/`.

### Video Validation

Run `go test ./internal/video` for real FFmpeg encoding, HDR, rotation, cancellation and HTTP coverage; `npm test` for renderer regressions; and `npm run smoke:video` after `npm run build:go` for native Electron file loading, encoding, streamed save/cancel, the 10 GB boundary and quit cleanup. The native smoke test requires a graphical desktop.

### App icons

Icon assets are committed to the repository. After updating `build/icon-source.png`, install ImageMagick and run `npm run build:icons` to regenerate PNG, ICO, ICNS, and frontend icons. Normal builds do not require ImageMagick.

### Contributing

Issues and Pull Requests are welcome.


### License

[MIT + Commons Clause](LICENSE) © 2026 PicPress Media Contributors — 禁止商业销售与商业托管服务。
