# PicPress Media v2.2.1

## What's changed

### Batch folder processing

- Choose a folder or drop a mix of images and folders to recursively import images from nested directories. Scanning shows the number of images found, supports cancellation, and reports unreadable items.
- Choose a flat view of all images or browse the original folder hierarchy, with a directory tree, an all-images view, and remembered display preferences.
- Keep selections when switching folders, and download all or selected images. ZIP export independently offers a flat layout or the original directory structure.
- Automatically number conflicting file and folder names to prevent overwrites. When some images fail to process, export successful results and see how many were skipped.

### Interface and language

- Adopted shadcn-vue / Reka UI foundations for buttons, dialogs, sliders and inputs, with consistent rounded corners, blue accents, and light/dark appearance.
- Added instant Chinese / English switching. The initial language follows the system and manual choices are remembered; switching preserves imported files, selections and results.
- Updated the video empty-state play icon and guidance, with direct video selection and drag-and-drop.

### Video compression

- Increased the per-file input limit to **10 GB**. The desktop app reads source files directly and streams previews and saved output, avoiding loading entire videos into memory.
- Added **quality, target size, and average video bitrate** modes. Use quality presets or a slider, set video bitrate from 0.1–100 Mbps, and see estimated size including audio.
- Target-size mode verifies actual output size and makes up to two additional adjustment attempts. Unmet targets are clearly marked and remain savable; resolution and frame rate are never reduced automatically.
- Keep source dimensions or choose 2160p / 1440p / 1080p / 720p / 480p or custom dimensions, preserving proportions and only downscaling. Keep the original frame rate or reduce it to 24 / 25 / 30 / 50 / 60 fps.
- Mute audio or select one track, with automatic or manual audio bitrate. Choose fast, standard or slow encoding, and output MP4 (H.264 / AAC) or WebM (VP9 / Opus).
- Convert common PQ / HLG HDR to SDR and handle video rotation correctly. Unsupported HDR, including Dolby Vision, is explicitly reported. An unavailable source preview does not prevent compression of formats supported by the decoder.
- View actual encoding progress, stage, attempt count, elapsed time and file-size changes. Cancel reading, compression or saving; tasks continue while navigating within the app or hiding its window.
- Results retain their processing parameters. Changed settings prompt a rerun; failed or canceled reruns preserve the previous successful result, and saving uses that result's format.
- Save through the system dialog with source-overwrite protection and reveal saved files in their folder. Quitting during a task offers to keep working or cancel and quit; temporary files are cleaned up while saved results are preserved.

## Usage notes

- All image and video processing runs locally. ffmpeg is bundled with the app.
- Video output retains only the main video and one selected audio track, or no audio when muted. Subtitles and other tracks are not exported.
- 10 GB means 10,000,000,000 bytes. Unfinished tasks do not resume after quitting; save any results you want to keep first.

**Full changelog:** [v2.2.0 → v2.2.1](https://github.com/Geniuskkk/PicPress-Media/compare/v2.2.0...v2.2.1)
