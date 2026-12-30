# PicPress renderer

Vue 3 renderer source. Dependencies and lockfile are managed at the repository root.

- `npm run dev:web`: browser preview; run `go run .` separately for the API on port 8080.
- `npm start`: Forge launches Electron, Vite and the Go sidecar.
- `npm run typecheck`: Electron/config and Vue type checks.
- `npm test`: Playwright browser tests in [tests/e2e](../tests/e2e/).

## Source layout

Route components live in `src/views/`. Keep feature-specific components, stores, and helpers together in `src/features/`.

| Feature | Responsibility |
| --- | --- |
| `image/` | Image import and selection, batch preferences, photo sizes and processing requests |
| `batch/` | Folder tree construction and navigation for the batch page |
| `watermark/` | Editor controls, templates, preview and export rendering |
| `video/` | Video job state and API calls |
| `settings/` | Settings dialog and theme selection |

Use relative imports within a feature, `@/` for the rest of `src/`, and `@shared/` for contracts shared with Electron. Common controls live in `src/components/` and translations in `src/i18n/`. See the [UI guidelines](../docs/DESIGN_NOTES.md).

Tailwind 4 uses `@tailwindcss/vite` and the CSS theme in `src/style.css`.
CropperJS 2 exports the selected pixels as PNG at source resolution; Go performs the final resize and encoding.
