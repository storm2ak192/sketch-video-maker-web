# Sketch Video Maker — Web (GitHub Pages)

A fully client-side port of [storm2ak192/sketch-video-maker](https://github.com/storm2ak192/sketch-video-maker), running as a static site on GitHub Pages.

Upload a picture and get a video of a hand sketching it on a whiteboard, then shading or colouring it in. Pick the hand, the style, the timing and the resolution, preview it, and download the video.

## What changed from the original

The original runs on Cloudflare Workers with a D1 database, an R2 bucket and the EveryApp account gateway. This port keeps the whole drawing engine and UI, and replaces the server pieces:

- **Accounts / gateway** — removed. No sign-in; the site works for anyone.
- **Projects and images** — stored in the browser's IndexedDB instead of D1 + R2. Projects are per-browser, not synced between devices.
- **Exported videos** — also stored in IndexedDB; downloads are served from the stored blob.
- **Routing** — hash-based (`/#/projects/<id>`) so every URL works on a static host.

Everything else (stroke tracing, hand sprites, preview, MediaRecorder export, options) is unchanged.

## Develop

```sh
pnpm install
pnpm dev      # local dev server
pnpm build    # static build into dist/
pnpm test     # unit tests
```

The site is deployed from the `gh-pages` branch, which holds the contents of `dist/`.
