# PicPress Media UI

## Typography

Use the system font stack: SF Pro / PingFang SC on macOS, Segoe UI / Microsoft YaHei on Windows, and system fallbacks elsewhere. No fonts or other UI assets are loaded from a remote service. Most controls use 12–14 px text; page titles carry the hierarchy. Chinese and English share the same layout and sizing rules.

## Spacing

Use a 4 px rhythm, 8 px between related controls, and 16–28 px for panels and dialogs. Keep the 61 px desktop navigation height and the cropper's remaining viewport space. Toolbars wrap when translated labels need more space.

## Color Palette

Neutral light background #FAFAFA with white surfaces; dark background #171719 with #242427 surfaces. Blue #007AFF (dark: #0A84FF) is the primary action. Red is reserved for destructive actions, and green indicates a successful result. Tokens live in frontend/src/style.css and use shadcn-vue's semantic names.

## Motion

Use the timing tokens in `frontend/src/style.css` and the shared transitions in `motion.css`. Press feedback takes 75 ms, frequent changes and exits take 120 ms, and panel entrances and selection indicators take 180 ms. The active indicator slides to its new position. New views fade in after the previous file inputs and live regions have unmounted.

Keep crop, watermark and slider positions tied directly to input. Animate progress with a left-anchored transform and use tabular figures for live values. Limit selection motion to the active thumbnail so a bulk change stays cheap. Respect `prefers-reduced-motion` for transitions, loading indicators and picker pseudo-elements.

## Component Rules

- Source-owned shadcn-vue components: Button, Input, Slider and Dialog, backed by Reka UI. Base source: https://shadcn-vue.com/r/styles/new-york-v4/ (MIT). components.json records the registry configuration; visual overrides are local.
- Shared control radius: 12 px. Dialogs use a larger 24 px radius and a soft, blurred overlay. Primary buttons use blue; secondary actions use outline or ghost variants.
- QualitySlider adapts a single numeric quality value to shadcn's array slider model and labels its thumb for keyboard and assistive technology users.
- AppDialog wraps the shared dialog with a title, focus trapping, Escape dismissal and focus restoration. Set theme on html so teleported dialogs use the selected appearance.
- Native file inputs keep OS pickers. Selects use the browser’s form and keyboard behavior with a themed `base-select` picker in Electron. Put `SelectValue` first inside a select so long labels truncate independently of the arrow. Browsers without customizable selects retain their native picker.
- UI copy lives in frontend/src/i18n/messages.ts. English must have the same message shape as Chinese. Store notification data and error keys rather than pretranslated text so language changes update the existing screen.
- Language defaults to the system locale (Chinese → zh-CN; otherwise English). The language button applies the change immediately, persists the manual choice locally, and updates document metadata without resetting media state.
- Video uses a flexible preview area and a 340 px scrolling settings panel. Keep source information, compression mode, dimensions, audio, and output settings in that order; reveal track and bitrate controls only when relevant.
- Video tasks live in Pinia across page navigation. Lock source replacement and settings during import, encoding and saving; keep cancellation available. Display FFmpeg progress, the current attempt and elapsed time, and reserve 100% for verified output.
- Results retain the parameters used to create them. Changing controls marks the existing result as outdated; a failed or canceled rerun keeps the previous result available. Show actual file sizes and distinguish unmet size targets visibly.
- Electron uses native save and quit dialogs with translated copy. Stream file-backed previews and exports; avoid full-video Blob URLs. The preview fallback must leave compression usable when the browser lacks the source codec.
- Batch uses a 304 px inspector. Match each pair of fields to the same two columns, with a 20 px gap and 36 px controls. Keep the batch action visible while settings scroll independently. Use the same grid at short window heights with tighter section spacing.
- Center import actions until the first image arrives. Show the current folder separately from batch and selection totals. Show the batch scope hint when filtering or selecting. Announce clean imports to assistive technology and keep skipped or unreadable files visible.
- A positive file size target sets automatic quality up to the displayed limit. Turning it off restores manual slider control. An empty dimension lets the processor choose that dimension.
- Single-image editing uses a 320 px inspector. Keep Basic settings and Watermark tabs above a scrolling panel, with Process fixed below. Only the active tool handles pointer input. The crop remains visible when switching tools.
- Watermark layout uses output pixels and crop-relative anchors. The preview and export share a single renderer. Draw selection borders, handles and guides outside the exported canvas. Store template layers and logo blobs locally, with watermarking off for each new image.
