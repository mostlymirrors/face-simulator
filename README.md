# Face Simulator

A grotesque, over-exaggerated 3D facial expression simulator. A procedurally generated puppet
head, driven by FACS Action Units, with sliders that go well past realistic into caricature.
Rubbery and cartoonish; no gore. Runs entirely in the browser: no backend, no downloaded models.

## What it does

- **Identity:** about 70 sliders for nose, eyes, brow, mouth, jaw, cheeks, ears, forehead, skin
  and whole-head proportions, plus creature parts (horns, tusks, crest, scales).
- **Expression:** 22 FACS Action Units with separate left and right sides, 8 base emotions,
  45 nuanced states, intensity and blend, animated transitions, and an exaggeration control that
  runs to 350%.
- **Randomizer:** seeded humans and nine kinds of humanoid, random expressions, small mutations,
  and locks for the parts you want to keep.
- **Sharing:** the address bar always holds a link to the current face. Presets are saved in the
  browser; faces can be exported and imported as JSON, and saved as PNG.
- **Camera and display:** free orbit, pan and zoom; preset views; lighting presets; adaptive
  quality; a hide-everything mode (H, or double tap on a phone).

## Run it

```
npm install
npm run dev
```

To open it from a phone on the same Wi-Fi: `npm run dev -- --host`, then visit the address it prints.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm test` | Unit tests |
| `npm run build` | Type-check and build the static site into `dist/` |
| `npm run snap` | Visual verification: screenshots and checks into `snapshots/` (needs `npx playwright install chromium` once) |

## Deploying

Pushing to `main` runs `.github/workflows/deploy.yml`, which tests, builds and publishes to
GitHub Pages. One-time setup: in the repository's Settings -> Pages, set the source to
"GitHub Actions".

## For contributors

`CLAUDE.md` documents the architecture, the conventions, and the rule that every change to the
face is checked by looking at the screenshots before it is called done.
