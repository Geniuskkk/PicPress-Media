# Electron Forge 迁移记录

迁移日期：2026-10-17。本次迁移随 v2.2.0 发布。

## 构建与目录

- 使用 Electron Forge 8 的 Vite 插件替代 electron-vite 和 electron-builder。
- Node 依赖和锁文件统一放在根目录，删除前端独立安装步骤。使用 Node 24 LTS（24.20+）执行 `npm ci`。
- `forge.config.ts` 负责开发启动、应用打包、安装包制作和资源钩子。三个 `config/vite.*.config.ts` 分别编译主进程、preload 和 Vue 页面。
- 主进程和 preload 输出 `.vite/build/main.cjs`、`preload.cjs`；页面输出 `.vite/renderer/main_window/`。配置文件使用 ESM。
- `npm start`、`npm run package`、`npm run make` 自动编译 Go sidecar。`npm run build:web` 只编译页面。
- `package` 输出 `out/PicPress Media-<platform>-<arch>/`；`make` 输出 `out/make/`。
- Go sidecar、FFmpeg、FFprobe 和动态库放入 `resources/bin/`。macOS 在最终签名前复制、修正并验证 libvips 动态库；Windows 按依赖递归复制 MinGW DLL；Linux 使用系统 libvips。
- 显式收集 HEIF/AVIF 动态插件及其编解码依赖，设置打包后的插件搜索路径。Fedora 安装依赖包含 `vips-heif`，Windows 构建依赖包含 `libheif`；仅复制 libvips 主库会使 AVIF 输出不可用。

## 主要版本

版本按迁移时稳定版查询结果固定，并提交单一锁文件。

| 组件 | 原版本声明 | 迁移时版本 |
| --- | --- | --- |
| Electron | 42.7.0 | 44.9.0 |
| 构建工具 | electron-builder 26.15.7 / electron-vite 4.0.1 | Electron Forge 8.0.1 |
| Vite / Vue 插件 | 7.3.6 / 6.0.8 | 8.3.4 / 6.0.10 |
| Vue | 3.5.40 | 3.5.44 |
| Vue Router | 4.6.4 | 5.4.0 |
| Pinia | 2.3.1 | 4.1.0 |
| Tailwind CSS | 3.4.19 | 4.3.3 |
| CropperJS | 1.6.2 | 2.3.1 |
| 图标 | lucide-vue-next 0.577.0 | @lucide/vue 1.59.0 |
| JSZip | 3.10.1 | 3.10.2 |
| TypeScript / vue-tsc | 5.9.3 / 3.3.7 | 6.0.3 / 3.3.13 |
| Go | 1.26.2 | 1.27.2 |
| chi | 5.3.1 | 5.5.0 |
| bimg | 1.1.9 | [44c1dfb](https://github.com/h2non/bimg/commit/44c1dfbd7e8088698bb032e690dacca1b90fe891)（兼容不提供 `vips7compat.h` 的 libvips 构建） |
| ffmpeg-static / ffprobe-static | 5.3.0 / 3.1.0 | 5.3.0 / 3.1.0（已替换，见下方打包评估） |

TypeScript 7.0.2 实测无法与 vue-tsc 3.3.13 配合运行：vue-tsc 加载 `typescript/lib/tsc` 时抛出 `ERR_PACKAGE_PATH_NOT_EXPORTED`。因此保留 TypeScript 6.0.3；没有使用 `legacy-peer-deps` 或新增 `skipLibCheck` 来绕过故障。

`@types/node` 使用匹配 Node 24 LTS 的 24.19.2，未跨到 Node 26 类型。FFmpeg 和 FFprobe 的 npm 包版本与实际程序版本可能不同。

Tailwind 4 改用官方 Vite 插件、CSS 主题和自定义 dark 变体。CropperJS 2 改为 Web Components API：从选区按原图分辨率导出无损 PNG，再交给 Go 缩放、编码。旋转、翻转和裁剪不会重复提交到后端；独立 API 客户端仍可使用 Go 的变换参数。

大图预览修复：Cropper 的居中方法依赖平移能力，初始化和旋转时临时允许程序平移；日常鼠标拖动仍操作选区。窗口变化时重新适配图片并保留裁剪内容和输出尺寸。选区启用浮点坐标，避免预览像素舍入导致大图越界或导出少一个像素。

## 安装包与 CI

| 平台 | 格式 | 构建环境 |
| --- | --- | --- |
| macOS arm64 | DMG + ZIP | macos-15 |
| Windows x64 | Squirrel Setup.exe、nupkg、RELEASES | windows-latest + MSYS2 UCRT64 |
| Debian / Ubuntu x64 | DEB | ubuntu-22.04 |
| Fedora x64 | RPM | Fedora 44 容器 |

Windows 旧版 NSIS 安装应先卸载；Squirrel 不会接管原安装目录。Linux 不再生成 AppImage，安装时由包管理器解决系统库依赖。RPM 在 Fedora 内编译，避免使用链接 Ubuntu 库的 Go 二进制。容器中仅将当前 GITHUB_WORKSPACE 加入 Git safe.directory，保证 Go 可以读取 VCS 状态；Windows 使用 UCRT64 工具链及对应的 libvips/libheif 包。

由于 CGO、libvips 和 ffmpeg 的原生依赖，构建脚本拒绝跨平台或跨架构打包。macOS 只支持 Apple Silicon。

CI 在版本标签上构建并发布，手动触发只生成构建产物。设置 `APPLE_SIGNING_IDENTITY` 可启用 macOS 身份签名；本次本地构建未配置开发者证书和公证。

## 视频工具的打包与体积评估

### macOS arm64 实测

在同一台 macOS 15.7.3 的 Apple Silicon 设备上比较两个 2.2.3 构建。基线已经移除了无关平台的工具，只有一对同版本的原生 FFmpeg 和 FFprobe。以下均为 MiB，按 1,048,576 字节换算。应用大小按普通文件逻辑长度求和，不重复计算符号链接。DMG 与 ZIP 使用产物的实际文件长度。

| 产物 | 基线 | 最终本地签名包 | 减少 | 降幅 | 参考目标 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 应用 | 443.64 | 333.53 | 110.11 | 24.8% | 350 |
| DMG | 195.51 | 112.54 | 82.98 | 42.4% | 160 |
| ZIP | 195.01 | 148.23 | 46.78 | 24.0% | 160 |

| 组件 | 应用原始 | 应用最终 | ZIP 原始 | ZIP 最终 |
| --- | ---: | ---: | ---: | ---: |
| Electron 框架与辅助进程 | 251.57 | 251.76 | 113.96 | 113.97 |
| FFmpeg、FFprobe 及其共享库 | 126.35 | 26.33 | 54.19 | 12.40 |
| libvips、插件和图像依赖 | 51.00 | 45.56 | 17.87 | 16.90 |
| Go 服务 | 11.19 | 7.28 | 6.26 | 3.01 |
| app.asar | 1.21 | 1.21 | 0.62 | 0.62 |
| 图标、许可、签名等 | 2.32 | 1.39 | 1.90 | 1.12 |
| ZIP 目录及头部 | — | — | 0.20 | 0.21 |

ZIP 各项来自压缩条目长度，四舍五入后相加可能略有偏差。DMG 按块压缩，多个文件可共用一个块，因此仅报告整个镜像的实测值。Electron 占最终应用约 75%，保留框架、辅助进程及语言资源。

### 单项实验与选择

每项从同一份基线应用复制后独立替换对应组件，重新制作默认格式 DMG 和 ZIP。最终组合另用 Forge 从源码构建，包含整包本地签名与更强的 DMG 压缩。下表中的时间单位为毫秒。

| 变更 | 应用 | DMG | ZIP | 启动 | 转码 | 结果与维护成本 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 基线 | 443.64 | 195.51 | 195.01 | 821 | 187 | 已按平台筛选原生工具 |
| Go 发布构建去符号 | 439.73 | 192.26 | 191.76 | 812 | 225 | 采用 `-trimpath -ldflags="-s -w"`。开发构建保留调试信息 |
| 仅保留目标平台图标 | 442.45 | 194.63 | 194.15 | 807 | 191 | 采用。同步调整打包资源与窗口图标路径，排除 npm 构建缓存 |
| Electron 仅保留中英文 | 436.13 | 193.33 | 192.68 | 793 | 191 | 放弃。系统菜单和原生对话框可能失去其他语言 |
| 图像库去本地符号 | 438.19 | 194.54 | 194.04 | 800 | 189 | 采用。只对打包副本执行 `strip -x -S`，保留全部插件和导出符号 |
| FFmpeg 同配置静态链接原型 | 367.63 | 165.35 | 164.88 | 853 | 205 | 用作对照。可简化库路径处理，应用与 ZIP 仍超限 |
| FFmpeg 共享库原型 | 343.26 | 153.58 | 153.05 | 800 | 194 | 采用并补齐输入解码器。需维护源码校验、依赖路径和签名 |
| 共享库加精简编译 | 337.47 | 150.88 | 150.38 | 807 | 192 | 放弃额外裁剪。只多省 5.79 MiB，每次变更滤镜或输出组合都需维护白名单 |

启动用 Playwright 启动 Electron 并等待首页标题可见。转码用各包内的 FFmpeg 将同一段 3 秒、1280×720、30 fps 的 H.264/AAC 视频缩至 854×480，使用 libx264 medium、CRF 24 和 AAC，包含进程启动时间。各组交替运行，首轮预热后取 3 次中位数。转码测量直接运行命令行，Go 去符号组的时间差也说明了样本波动。最终签名包与基线另做配对复测，启动从 821 到 828 ms，转码从 197 到 190 ms。样本量有限，不据此宣称性能提升。

通过 `otool -L` 递归追踪 Go 服务的依赖，直接或间接引用 65 个图像库，加入动态加载的 HEIF 等插件入口后共 71 个。没有发现可直接删除的孤立库。使用 `nm -gUj` 逐库比对，去符号前后导出名称相同。

使用相同的 FFmpeg 9.0.2 源码和输入输出配置，对照两种 `libav*` 链接方式。静态链接的两个程序及 dav1d 共 50.35 MiB，比 npm 预编译包少约 76 MiB，这部分来自构建配方、外部依赖和符号处理等差异。改为共享 `libav*` 后又省 24.37 MiB。两种方式均使用包内 dav1d 动态库。静态组单独与共享组配对计时，该轮共享组启动 813 ms、转码 206 ms。
共享原型中的视频工具合计 25.98 MiB。精简原型保留解码和解封装，仅按现有流水线选择编码器、封装器、输入设备与滤镜，工具合计 20.18 MiB。两个原型都通过了主要视频用例，但都缺少 `dvb_teletext`。最终构建加入 libzvbi 后达到 26.33 MiB，保留基线列出的全部 499 个可解码 ID 和 362 个解封装条目。该对比覆盖输入能力清单，未逐个测试所有格式，也不保证两套 FFmpeg 的所有命令行扩展相同。

### 安装包压缩

在同一份基线应用上转换镜像格式和调整 ZIP 压缩级别。DMG 计时包含挂载、复制与卸载，ZIP 计时为解压。每种格式在本机测一次，所有普通文件解出后 SHA-256 与基线一致。

| 压缩方式 | 下载 MiB | 取出应用用时（秒） | 选择 |
| --- | ---: | ---: | --- |
| DMG UDZO | 195.51 | 5.44 | 原有格式 |
| DMG ULFO | 193.56 | 5.05 | 下载体积收益小 |
| DMG UDBZ | 185.25 | 28.82 | 耗时最长 |
| DMG ULMO | 147.70 | 15.38 | 采用。Apple Silicon 系统支持，牺牲一次性安装速度，减少 47.81 MiB 下载 |
| ZIP 默认 | 195.01 | 0.88 | 保留 Forge 默认实现 |
| ZIP 级别 9 | 194.63 | 0.85 | 收益仅 0.38 MiB，不增加额外重打包步骤 |

### 构建、复查和适用范围

- 开发启动和打包使用相同来源的工具。运行 `npm run build:media` 可把开发工具准备到 `sidecar-bin/media`。安装包只带一对目标架构的工具，Electron 通过环境变量传给 Go。
- macOS arm64 与 Linux x64 从 [FFmpeg 官网](https://ffmpeg.org/releases/) 下载 9.0.2 源码并校验 `scripts/ffmpeg-source.sh` 中的 SHA-256。两端均将私有共享库放入 `bin/fflib`，分别通过 `@executable_path` 和 `$ORIGIN` 解析。Linux 从 VideoLAN 固定提交编译 x264，并随包提供 libvpx、Opus、zimg 和 libaom。构建环境还需要 README 中列出的系统依赖。
- Windows x64 使用 [gyan.dev 发布的 9.0.2 essentials ZIP](https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.0.2-essentials_build.zip)。升级时下载压缩包，独立计算 SHA-256，与[发布方校验值](https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.0.2-essentials_build.zip.sha256)比对。更新 `scripts/windows-media.mjs` 中的版本与摘要。构建和缓存恢复均在解压前验证 ZIP。
- 升级时同步更新三端的 `scripts/media-tools.mjs` 版本标识。macOS 将工具的输入能力与 `tests/smoke/fixtures/macos-inputs.json` 的已验证基线比对。各平台都使用由测试图案生成的 `tests/smoke/fixtures/hevc.mp4` 验证解码和 MOV 转码。两个测试文件需要随仓库提交，均不进入安装包。
- Forge 在制作安装包前检查 ASAR、重复工具、架构、实际版本、编码器及 HDR 滤镜，并运行真实转码。macOS 仍检查动态库路径并签名。打包和发布流程不执行体积或签名校验。
- 用 `npm run dist:mac` 构建。

### GitHub Actions 的 macOS 编译缓存

发布工作流与默认分支共用 `.github/actions/ffmpeg-mac`。由于 [GitHub 限制不同标签之间的缓存读取](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#restrictions-for-accessing-a-cache)，当 `main` 上的 `package.json`、编译脚本、缓存 action 或预热工作流变化时，`ffmpeg-cache.yml` 会提前准备缓存。若标签构建先开始或缓存已被清理，发布任务会自行编译。

运行 `bash scripts/build-ffmpeg-mac.sh --cache-key` 可查看构建指纹。指纹包含脚本内容（含源码版本、校验值、编译参数）、系统与架构、Clang、SDK 及 Homebrew 库的版本路径和链接文件校验值。应用版本不参与计算。CI 只上传该指纹目录下的工具、共享库、许可证、构建信息和校验清单。

恢复时仅匹配相同指纹。运行 `bash scripts/build-ffmpeg-mac.sh --warm-cache` 会检查文件清单、SHA-256 及工具执行权限。日志中的 `Using verified FFmpeg` 表示可复用。文件缺失或损坏时自动从校验过的源码重建，源码包也损坏时重新下载。仅重建后保存新缓存，用运行编号与尝试次数区分同一指纹的修复副本。缓存服务不可用时仍会尝试编译，源码校验和发布检查照常执行。

### 验证结果与限制

- 本机通过类型检查、Go 测试、13 项 Node 测试和 55 项 Playwright 回归。另用 `PIC_PRESS_TEST_BIN_DIR` 指向应用内的 `Contents/Resources/bin` 重跑 Go 视频测试，覆盖旋转、音轨、HDR、取消与流式接口。
- 用 `hdiutil verify` 检查 DMG 并只读挂载，用 `ditto` 解压 ZIP。两者各 365 个普通文件与构建目录逐一核对 SHA-256。两份应用均通过 `codesign --verify --deep --strict`。另逐个验证了 Go 服务、两个视频工具和附带动态库的 arm64 架构和签名。使用本地 ad hoc 签名，没有 Developer ID 身份签名和 Apple 公证。
- 分别从两个产物运行包级、Electron 和桌面视频测试。覆盖 H.264/H.265 输入、MP4/H.264/AAC、WebM/VP9/Opus、PQ 和 HLG 转 SDR、文件导入、预览、保存、取消与退出清理。相同的 3 秒 640×360 无损源经两版 H.264 和 VP9 编码后，分别解码为原始画面，逐种编码的 SHA-256 一致。
- 图片测试中，JPEG、PNG、WebP、GIF 各转 JPEG、PNG、WebP、AVIF，16 组响应逐字节相同。两版直接向 `/api/process` 提交 TIFF、HEIC、HEIF、AVIF 样片时都在内容识别阶段返回 HTTP 400。单独调用包内 libvips 解码上述八种图片并缩放至 64×40 PNG，结果全部一致。本轮未修改接口的上传校验。部分 WebP 探测出现 EXIF 警告，两版均能完成解码及尺寸校验。
- 以上数据仅对应本机 macOS arm64。基线和最终包中的 Go 服务及 libvips 均标记最低系统版本为 15.0。未验证其他 macOS 版本、Windows x64 和 Linux x64 的实际安装包，后两者保留各自 CI 的原生构建与测试。

## 发布构建兼容性修复

- Windows 的 `objdump -p` 会输出大量导出和展开表；DLL 依赖扫描改为流式逐行读取，避免同步调用默认缓冲区的 `ENOBUFS`，并在工具执行失败时保留诊断信息。
- CI 的 Linux `--targets` 使用已配置实例名 `deb` / `rpm`。Forge 按实例的 `name` 匹配；使用 npm 包名会创建默认 Maker，丢失图标、运行依赖和自定义 spec 配置。
- Fedora 44 的 RPM 会进入独立构建子目录。使用 `build/rpm.spec.ejs` 从 `%{_topdir}/BUILD/usr/.` 复制暂存文件，避免上游模板的相对路径 `usr/*` 找不到文件。模板保留上游 MIT 许可。
- `npm run test:packaging` 验证超过默认缓冲区的大输出、分段行与子进程错误，并通过 Forge 实际目标解析检查 CI 参数保留 Maker 配置。CI 安装依赖后运行 `npm run test:node`，其中包含这些打包测试。

## 验证命令

```bash
npm ci
npm run typecheck
npm run test:packaging
npm run build:web
go test ./...
npx playwright install chromium
npm test
npm run make
npm run smoke:package
npm run smoke:electron
```

迁移时在本地 macOS arm64 验证的内容如下。

- Electron/config 和 Vue 类型检查、Go 包编译检查。
- 最终锁文件的干净 `npm ci` 和 Forge 开发启动。
- 13 项浏览器回归：原图分辨率、顺时针旋转、水平和垂直翻转、旋转后翻转、比例与照片尺寸预设/深色模式/导航、EXIF 方向、大图拖入/窗口缩放后保留裁剪、竖图与小图居中、贴边手柄拖动、手动输入尺寸及窗口缩放后保持。
- 打包应用的健康检查、PNG/JPG/WebP/AVIF 图片缩放、MP4/H.264 和 WebM/VP9 编码。
- 打包 Electron 的 file:// 加载、preload 端口注入、真实图片处理、哈希路由刷新、macOS 隐藏/恢复窗口和退出后 Go 服务关闭。
- macOS 打包钩子检查动态库依赖路径并签署原生程序和动态库。

Windows 和 Linux 的安装验证仍需在对应平台执行；CI 已配置，尚未远程运行。`smoke:electron` 需要桌面会话，当前 CI 在 macOS 执行。

## 已知上游依赖问题

`npm audit` 仍报告 DMG 制作工具链中的 4 项 high 记录，来自同一条 `image-size → appdmg → electron-installer-dmg → @electron-forge/maker-dmg` 依赖链。这些是构建工具，不进入应用运行时依赖。当前 Forge Maker 没有兼容的自动修复；未强制覆盖不兼容的大版本。应跟踪上游修复后更新锁文件。

参考：[Forge 8 发布说明](https://github.com/electron/forge/releases/tag/v8.0.1)、[Forge 文档](https://www.electronforge.io/)、[CropperJS 2 迁移指南](https://fengyuanchen.github.io/cropperjs/migration.html)。
