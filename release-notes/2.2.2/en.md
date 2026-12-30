# PicPress Media v2.2.2

## What's changed

### Image watermarks

- Add text or a PNG, JPG or WebP logo in the single-image editor. Start with a preset such as ID protection. The editor replaces `[date]` in your text with the current date at export.
- Center, angle, tile or place a watermark in a corner. Adjust the font, color, opacity, outline, shadow and tile spacing. Drag the watermark to move it and use the handles to rotate or resize it. Undo and redo are available.
- Combine multiple layers, change their order or hide individual layers. Save all layers and logos as a local template, then open **View all** to reuse, rename or delete it.
- **Watermark only** keeps rotations and flips, exports the crop at its original pixel dimensions, removes EXIF metadata and ignores file size targets. Turn it off to restore your regular export settings.
- The export format defaults to **Match original**. You can also choose JPG, PNG, WebP or AVIF. If the original format is unavailable for export, the editor displays a notice and uses lossless PNG.

### Settings and software updates

- Open Settings with the gear in the top-right corner, `⌘ ,` on macOS or `Ctrl ,` on Windows and Linux. Choose a language and appearance or follow the system, and decide whether to show the folder display prompt on import.
- By default, the desktop app checks GitHub for the latest stable release on the first launch each day. A red dot on the gear signals an update. Read the notes in your interface language, skip a version or disable automatic checks. Manual checks still show skipped versions.
- Choose where to save the installer, track the background download or cancel it. The app verifies the SHA-256 checksum after downloading and again before opening the installer. You complete the installation yourself.

### Batch processing

- The **Output settings** panel on the right groups dimensions, format, target size and quality. Selections and the processing button stay visible in smaller windows.
- Enable **Limit file size** to see the quality ceiling for automatic compression. Turn it off to adjust quality manually, then turn it back on to restore the previous size target.
- **Select visible** adds the images in the current view to your selection. Processing and **Download all ZIP** still apply to the entire batch.

### Build compatibility

- Updated the macOS packaging environment for Apple Silicon and fixed an image processor build failure when newer libvips packages omit the legacy compatibility header.

## Usage notes

- Watermarking starts off for each new image. Enabling it restores your last settings. **Download** applies your latest edits.
- **Watermark only** uses lossless encoding for PNG and WebP and maximum quality for JPG and AVIF. Files may grow larger. JPG fills transparent areas with white.
- All image and video processing stays on your device. Update checks never upload media files. If no verifiable installer matches your device, choose **View release** to download one manually.

**Full changelog:** [v2.2.1 → v2.2.2](https://github.com/Geniuskkk/PicPress-Media/compare/v2.2.1...v2.2.2)
