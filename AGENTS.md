# MangaMotion Studio — Engineering, Design & QA Rules

## Architecture Snapshot
- **Stack:** Zero-dependency Node.js 20+ ESM (`server.mjs`, `sources.mjs`, `store.mjs`, `api/index.mjs`) + vanilla frontend (`public/index.html`, `public/css/style.css`, `public/js/app.js`, `public/js/panelDetector.js`, `public/js/cinemaRenderer.js`, `public/js/audioEngine.js`, `public/sw.js`).
- **Storage:** Neon Postgres HTTP SQL (`storageMode: "postgres"` on Vercel) with serialized atomic local-disk fallback.
- **Deploy:** Pushing to `main` (`https://github.com/dadireal/manga-motion-studio`) auto-deploys to `https://manga-motion-studio-ten.vercel.app`.
- **Google OAuth:** Registered on the production origin (`https://manga-motion-studio-ten.vercel.app/api/auth/google/callback`).
- **PWA Cache:** Always bump `SHELL_CACHE` in `public/sw.js` whenever changing `public/index.html`, `public/css/style.css`, or `public/js/*`.

## Design System — "Ink & Cinema"
- **Palette discipline:** Reserve Shonen Crimson (`#e11d48`) strictly for primary CTAs and active navigation/reading states. Keep secondary action buttons neutral and cohesive across all 4 themes (`dark`, `amoled`, `sepia`, `light`).
- **Light & Sepia contrast:** Never pair `var(--text-1)` with hardcoded dark backgrounds (`rgba(9, 9, 11, ...)` or `rgba(15, 23, 42, ...)`). Dark overlay pills (cover badges, toasts, floating pills) must explicitly set `#f4f4f6`.
- **Native mobile PWA layer:**
  - Keep `viewport-fit=cover, interactive-widget=resizes-content`.
  - Keep `@media (pointer: coarse) { input, textarea, select { font-size: 16px; } }` (never disable pinch-zoom).
  - Gate hover lifts behind `@media (hover: hover) and (pointer: fine)` and provide instant `:active` `scale(0.97)` feedback.
  - Keep `overscroll-behavior: contain` on all drawers/modals/popovers and `overscroll-behavior-y: none` in reader & standalone PWA.
  - Keep `dir="ltr"` on numeric counters (`2 / 8`, `12 / 73`) inside RTL layouts.
- **Popovers & Menus:** Never place `position: fixed` or edge-anchored popovers inside a `backdrop-filter` sticky header (it creates a containing block and clips on narrow phones). On `<= 768px`, open menus (`#themeMenu`, `#switchSourceMenu`, `#readerDisplayPopover`, `#readerCinemaToolsPopover`) as viewport-safe Bottom Sheets; on desktop, clamp coordinates inside `[12px, innerWidth - width - 12px]`.

## Cinema Engine & Sources Guardrails
- **Panel detection (`public/js/panelDetector.js`):** Always pre-detect enclosed `pageSpeechBubbles` before gutter splitting, reject cuts that slice speech bubbles, expand boxes to 100% enclose overlapping bubbles, and guard dark full-bleed art (`isDarkFullBleedArt`) from false dark-gutter splits.
- **Camera (`public/js/cinemaRenderer.js`):** In interactive/paused mode, always fit 100% of panel width & height (`allowDynamicPan = false`) so right & left Arabic speech bubbles are never cropped.
- **Security:** Host-pin all outbound source normalizers against SSRF, sanitize user-controlled map keys against prototype pollution, enforce strict JSON body limits & sliding-window rate limits, and use parameterized SQL (`$1`, `$2`, ...).

## Mandatory Pre-Done Checklist (Every UI/UX Change)
1. Run `npm run check` and `node --check public/sw.js`.
2. Verify visually across **Phone (`375px` / `393px`)**, **Tablet (`768px`)**, and **Desktop (`1280px`)** when browser testing is requested:
   - Zero horizontal overflow (`scrollWidth <= innerWidth`).
   - Test **edge states**: long signed-in Google username + avatar photo, long chapter titles (`الفصل 1 - ...`), all popovers/menus open, and both **Dark** & **Light** themes.
   - Check all 4 core screens: **Home** (covers visible above fold), **Series Detail** (bold cover + title before CTAs + visible backdrop), **Reader Start Overlay** (modes clearly discoverable), and **Active Reader** (always-visible 4-mode bar + tools scroll cue).
