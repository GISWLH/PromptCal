# PromptCal brand

The README artwork is generated, not drawn by hand, so it can be re-rendered when something changes (the version stamp on the header, a new palette, fresh screenshots). Everything shares the app's own drawing code: `lib.js` ports the torn-paper edges from `desktop/src/art.ts`.

**Inks:** blue `#2b50ff` · pink `#ff4f9a` · yellow `#ffc21a` · teal `#00a88f` · ink `#1d1a17` · paper `#f8f3e9`.
Shapes overprint each other (multiply) and carry a riso speckle (`risoDefs` in `lib.js`).
**Type:** Instrument Serif (italic for display), Instrument Sans for small caps, JetBrains Mono for prompts, Caveat for hand notes.

| Source | Output in `.github/assets/` |
| --- | --- |
| `header.html` (`?social=1` for the 1280×640 card) | `header.png`, `social-preview.png` |
| `logo.html?mode=solo` | `logo.svg`, `logo.png` |
| `icon.html` | `app-icon.png` (macOS-style tile) |
| `spots.html?id=desk\|talk\|sync\|inbox\|inks\|keys` | `spot-*.png` |
| `shoot.mjs` + `compose.html` | `hero.webp`, `hero-dark.webp`, `palettes.webp`, `command-palette.webp` |

## Re-rendering

```bash
cd docs/brand
npm install
mkdir -p fonts out/shots final
# fonts (all OFL): Instrument Serif from desktop/node_modules/@fontsource/instrument-serif/files/
#   (instrument-serif-latin-400-{normal,italic}.woff2 and .woff), plus InstrumentSans.ttf,
#   JetBrainsMono.ttf and Caveat.ttf from github.com/google/fonts (ofl/…)
python contours.py 1280 560 930 290 out/contours-header.json 13 7   # topographic lines (numpy, scipy, scikit-image)
python -m http.server 8711 &                                       # pages load fonts and JSON over HTTP
node render.mjs "http://127.0.0.1:8711/header.html" final/header.png 1280 560 2 1200
OMIT=1 node render.mjs "http://127.0.0.1:8711/logo.html?mode=solo&size=512" final/logo.png 512 512 2 800 "#solo svg" final/logo.svg
```

Screenshots come from the real app: run the server with a throwaway `DATA_DIR` and `DEV_CORS=http://localhost:1420`, seed it with `node seed.mjs` (fictional data), start `npx vite` in `desktop/`, then `node shoot.mjs out/shots/hero-week.png 1280 860 inbox=1 hover=480,52` and compose with `compose.html?mode=hero|fan|crop`. Set `CHROME=/path/to/chrome` if Chrome isn't in its usual place.
