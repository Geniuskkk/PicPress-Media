# AGENTS.md

This file provides guidance to ai when working with code in this repository.

## Architecture

PicPress Media is a cross-platform desktop app built as **Electron + Vue 3 frontend + Go sidecar**. All media processing happens locally via the Go sidecar; nothing is uploaded to external services.

```
Electron main process (electron/main/)
  ├── Spawns Go sidecar on a random 127.0.0.1 port
  ├── Injects FFMPEG_PATH / FFPROBE_PATH env vars into the Go process
  ├── Passes the port number to the renderer via additionalArguments → preload → contextBridge
  └── Opens BrowserWindow loading the Vue 3 frontend

Go sidecar (main.go, internal/)
  ├── chi router with CORS, logging, recovery, gzip middleware
  ├── /api/health            — health check
  ├── /api/process           — single image processing (bimg/libvips)
  ├── /api/batch             — batch image processing → streaming ZIP
  └── /api/video/*           — video inputs, jobs, media and legacy process endpoint

Vue 3 frontend (frontend/)
  ├── Hash-based routing (required for file:// in packaged Electron)
  ├── Pinia stores in features/image/ and features/video/ preserve state across routes
  ├── TailwindCSS + dark mode persisted in localStorage
  └── API calls use window.electronAPI.apiPort (Electron) or '' (browser dev via Vite proxy)
```

### Image processing pipeline (Go)

The Go API applies EXIF auto-orientation → rotate → flip → crop → resize → format/quality conversion → target-size iteration.
The Editor uses CropperJS 2 to export its selection at source resolution as lossless PNG, including rotation and flip. It sends no crop/transform parameters to Go, which only resizes and encodes this result. Direct API clients can still use the Go crop/transform pipeline.

### Video processing pipeline (Go)

- Writes uploaded file to a temp dir, runs ffmpeg, reads output back
- When `max_size_mb > 0`: probes video duration with ffprobe, calculates target bitrate (`(MB * 8192) / duration_seconds`), uses `-b:v` with VBV bufsize for MP4
- When no size target: uses CRF encoding (quality slider maps to CRF 40 down to ~18)
- MP4 and MOV: H.264 (libx264) + AAC, WebM: VP9 (libvpx-vp9) + Opus

## Commands

```bash
# Node 24 LTS (>=24.20), Go 1.27.2, libvips required
npm ci
npm start                    # Forge: compile Go + start Electron/Vite
npm run typecheck            # Electron/config and Vue types
npm run build:web            # standalone renderer build
npm run build:media          # prepare verified media tools for standalone Go video tests
npm run build:go             # optional standalone Go compilation
npm run package              # Forge application directory in out/
npm run make                 # Forge installers in out/make/
npm run dist:mac             # macOS arm64 DMG + ZIP (on arm64 Mac)
npm run dist:win             # Windows x64 Squirrel
npm run dist:linux           # Linux x64 DEB/RPM, use --targets for one maker
npx playwright install chromium
npm run test:node            # Node tests for packaging and updates
npm run test:packaging       # packaging subset only
go test ./...                # Go tests live alongside their packages
npm test                     # Playwright renderer regressions
npm run smoke:package        # packaged health/image/MP4/WebM smoke test
npm run smoke:electron       # packaged desktop UI/lifecycle test (requires display)
npm run smoke:video          # desktop video integration (build Go first)
```

## Project layout

| Directory | Purpose |
|-----------|---------|
| `electron/main/` | Electron main process: window creation, sidecar lifecycle |
| `electron/preload/` | contextBridge — exposes `apiPort` to renderer |
| `shared/` | Contracts shared by the Electron and renderer processes |
| `frontend/src/views/` | Vue route components (Home, Editor, Batch, Video) |
| `frontend/src/features/` | Components, stores and logic grouped by image, batch, video, settings and watermark |
| `frontend/src/components/` | Reusable controls and shadcn-vue primitives |
| `internal/handler/` | Go HTTP handlers (parse form, validate, delegate to processor) |
| `internal/processor/` | Image processing with bimg and libvips |
| `internal/video/` | Video API, job lifecycle, probing and encoding |
| `config/` | Vite configs for main, preload and renderer |
| `scripts/` | Go and icon builds, resource preparation and sidecar verification |
| `tests/node/` | Node test runner suites (`*.test.mjs`) |
| `tests/e2e/` | Playwright browser suites (`*.spec.ts`) and their fixtures |
| `tests/smoke/` | Standalone package, Electron and video checks |
| `docs/` | UI design notes and Forge migration record |
| `build/` | App icons and macOS entitlements plist |
| `sidecar-bin/` | Compiled Go binary output (gitignored) |

## Key details

- **macOS window behavior**: clicking red ✕ hides the window (app stays in Dock); `Cmd+Q` quits. `window-all-closed` does NOT quit on macOS. The `before-quit` event sets `isQuitting = true` so the close handler knows this is a real quit.
- **Hash routing**: `createWebHashHistory()` is required because the packaged app loads `file://.../index.html` where HTML5 history mode would break.
- **API base URL**: in Electron, the preload script reads `--api-port=N` from `process.argv` and exposes it via `contextBridge`. The clients in `features/image/imageApi.ts` and `features/video/videoApi.ts` use this port in Electron and the Vite proxy in browser development.
- **ffmpeg/ffprobe resolution**: `shared/media-tools.mjs` resolves the native pair under `sidecar-bin/media` in development and `resources/bin` in production. Electron passes both paths to Go. Keep the FFmpeg source version and checksum in `scripts/ffmpeg-source.sh`, the Windows archive and digest in `scripts/windows-media.mjs`, and tool build IDs in `scripts/media-tools.mjs` in sync. Forge runs package smoke tests before creating installers.
- **CGO required**: the Go sidecar depends on `bimg` (C bindings to libvips), so cross-compilation is not supported. macOS and Windows builds must happen on their respective OS.
- **Forge**: `forge.config.ts` configures Vite main/preload/renderer builds. Main/preload output is CommonJS (`.vite/build/main.cjs`, `preload.cjs`); config files are ESM. All dependencies and the lockfile live at the root.
- **macOS packaging**: the `verify-sidecar.mjs` Packager `afterCopyExtraResources` hook (before final app signing) uses `dylibbundler` to bundle libvips `.dylib` files into the app bundle, then verifies no external dylib references remain. The macOS package uses the FFmpeg shared libraries in `bin/fflib`, built from verified source. Check README prerequisites. Forge signs the finished bundle in postPackage. Packaging does not run signature or size verification.
- **HEIF/AVIF**: `prepare-resources.mjs` also collects loadable HEIF modules and codec dependencies on macOS/Windows. Packaged sidecars set `VIPSHOME` and `LIBHEIF_PLUGIN_PATH` to bundled locations. Fedora requires `vips-heif`; Windows builds need MinGW `libheif` explicitly.
- **Cropper geometry**: keep `selection.precise = true` to preserve source pixels; programmatic centering temporarily enables `image.translatable` because `$center()` uses `$move()`. A ResizeObserver refits the preview while preserving the source crop and export dimensions.
- **CI**: GitHub Actions workflow in `.github/workflows/release.yml` triggers on `v*.*.*` tags, builds on macos-15 (arm64), windows-latest, ubuntu-22.04 (DEB), and Fedora 44 (RPM), then creates a GitHub Release with all artifacts.

- **Upgrade constraint**: TypeScript is pinned to 6.0.3 because vue-tsc 3.4.5 cannot load the TypeScript 7 compiler internals. Do not bypass this failure with skipLibCheck or legacy-peer-deps.
- **Batch UI**: runs up to four concurrent single-image requests per batch and creates ZIPs with JSZip. `/api/batch` is a separate server-side API.

## Release documentation policy

- Keep README.md focused on product usage, installation, and development. Never add per-version changes or release history to README.md.
- Store release descriptions in `release-notes/<version>/zh-CN.md` and `release-notes/<version>/en.md`. Both Markdown versions are required and must describe the same changes.
- These files provide copy-ready GitHub Release body text. The user manually copies them into the Release after publishing; do not automatically publish or overwrite release descriptions unless explicitly requested.
- Update the release-notes index for each release. Keep version-specific details out of the root README.
- Do not commit `build/ICON-DESIGN.md`; this design note was intentionally removed.

## Agent skills

### Issue tracker

任务和规格使用本地 Markdown，保存在 `.scratch/`。参见 `docs/agents/issue-tracker.md`。

### Triage labels

使用五个默认分诊状态。参见 `docs/agents/triage-labels.md`。

### Domain docs

使用单上下文布局：根目录 `GLOSSARY.md` 和 `docs/adr/`。参见 `docs/agents/domain.md`。
