# PicPress Media v2.2.4

## What's changed

### Video compression

- You can now **export MOV files**. Choose MOV under **Output format** to encode video with H.264 and audio with AAC. The app remembers your choice the next time you open it.
- After you replace a video, the frame rate menu now shows the new video's original frame rate even when the menu is closed.

### Image cropping and navigation

- Fixed a thin transparent border that could appear when cropping right up to an image edge, including after rotating or flipping the image. Transparent and semitransparent areas in the source are preserved.
- The app icon and navigation links in the title bar no longer respond to dragging, so you won't accidentally drag a local file link onto your desktop while moving the window.

### Software updates

- PicPress Media now uses your system proxy settings when checking for updates, loading release notes, and downloading installers.

### Smaller downloads

- Each platform now bundles a single pair of FFmpeg and FFprobe binaries built for its architecture, both updated to **9.0.2**. Videos are still processed locally, with no extra tools to install.
- The Apple Silicon app and its downloads are smaller. The DMG uses stronger compression, so copying the app during installation may take a little longer.

**Full changelog:** [v2.2.3 → v2.2.4](https://github.com/Geniuskkk/PicPress-Media/compare/v2.2.3...v2.2.4)
