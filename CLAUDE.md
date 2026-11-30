# Face Simulator

A grotesque, over-exaggerated 3D facial expression simulator: a procedurally generated puppet
head (Spitting Image meets a FACS rig) with identity sliders, Action Unit expressions, emotion
presets and a seeded randomizer. Rubbery and cartoonish; never gore. Static site, no backend.
Targets desktop Chrome and a Pixel 8 (412x915 CSS px, touch only).

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server (`npm run dev -- --host` to open it from a phone on the same Wi-Fi) |
| `npm test` | Vitest unit tests (math only: RNG, topology, later blending / clamping / URL state) |
| `npm run build` | Type-check (`tsc --noEmit`) then production build to `dist/` |
| `npm run snap` | Visual verification: screenshots to `snapshots/`, console errors to `snapshots/console.log` |
| `npm run snap -- --quick` | Fast loop: desktop only, the general sheet |
| `npm run snap -- --bench` | No screenshots: share-link check + CPU timings per quality level |
| `npm run snap -- --only=anger,profile --viewport=pixel8` | Filter shots / viewport |

## Visual verification rule (non-negotiable)

After **every** change that can affect how the face looks (mesh, deformers, expressions, parts,
materials, lighting, camera framing, UI layout):

1. Run `npm run snap`.
2. **Open and look at the images** (`snapshots/contact-desktop.png`, `snapshots/contact-pixel8.png`,
   and full-size shots of anything suspicious). Passing tests are not evidence the face is right.
3. Read `snapshots/console.log`; it must report `errors: 0`.
4. Fix anything anatomically broken before saying the work is done: intersecting lips, teeth
   poking through skin, collapsed or inverted geometry, eyes leaving their sockets, creases or
   seams, parts detached from the head, UI covering the face.

A phase is only finished when tests pass, the build passes, the snapshots have been looked at,
and the result is committed.

`snap` required set, at 1440x900 (`desktop`) and 412x915 (`pixel8`): neutral; each base emotion at
100% and 250% exaggeration; front / 3/4 / profile; one random human; one random humanoid. Shots
whose feature is not built yet are still captured and listed as `PLACEHOLDER` in `console.log`.
Headless Chromium renders with software WebGL: fine for geometry and layout, useless for
measuring frame rate.

## Architecture

Coordinates: +Y up, +Z out of the face, +X towards the head's **left** ear. Head radius is about
1 unit (crown y=+1, eyes y=-0.06, mouth y=-0.65, chin y=-1.1, neck cut y=-1.8).

```
src/face/        head mesh and parts
  baseMesh.ts      cube-sphere topology, face-concentrated, with a real mouth slit + inner-lip rings
  headShape.ts     canonical(): unit direction -> featureless skull/jaw/neck; landmark projection
  deformers.ts     Gaussian deformation fields evaluated on canonical positions
  baseShape.ts     DATA: default deformer stack, mouth / eye / ear proportions, skin palette
  identityData.ts  DATA: what each identity slider does (MODS reshape base deformers, ADDITIVE add new ones)
  identity.ts      resolveIdentity(values): skull proportions, final deformer stack, eye/ear/lip/skin settings
  skinTone.ts      skin palette from tone / hue / ruddiness
  headGeometry.ts  computeHead(): topology -> positions + vertex colours + landmarks + bounds (pure math)
  pose.ts          RigPose (jaw, tongue, gaze, lids) and poseFromValues(); the only thing that moves the rig
  auDeltas.ts      bakes each AU channel into sparse per-vertex deltas for the current identity (pure)
  jaw.ts           jaw weights + hinge rotation of the skin (pure)
  normals.ts       fast typed-array vertex normals (runs every animated frame)
  mouthLayout.ts   where teeth / gums go so they stay behind the lips (pure)
  mouthParts.ts    MouthRig: teeth, gums, palate dome + floor bowl (the mouth bag), tongue
  eyes.ts          EyeRig: eyeballs (procedural iris texture, gaze) + hemispherical eyelid shells
  head.ts          Head class: build(identity) then applyPose(pose) every time the pose changes
  ears.ts          ears as separate meshes
  extras.ts        horns, head crest, tusks: all from one tapered-tube helper
src/expression/  aus.ts DATA: every FACS Action Unit (fields, rig contributions, wrinkles, soft limit)
                 evaluate.ts: slider values -> activations + RigPose + wrinkle weights (pure)
                 emotions.base.ts / emotions.nuanced.ts DATA: emotion recipes (8 base, 45 nuanced)
                 blend.ts: recipe expansion, base/nuanced mixing, composeValues() (pure)
                 transition.ts: ExpressionAnimator (exponential easing, frame-rate independent)
                 alive.ts: AliveLayer (seeded blinks, saccades, micro-expressions, breathing)
src/random/      rng.ts seeded RNG; archetypes.ts DATA: humanoid archetypes as slider ranges;
                 randomize.ts: generateIdentity(seed, kind), locks, mutate, randomExpression (pure)
src/state/       schema.ts (every slider as data), clamp.ts, store.ts, emotionState.ts;
                 urlState.ts: share-link encode / decode (pure);
                 presets.ts: JSON face files + preset store over localStorage (pure, storage injected)
src/ui/          pane.ts Tweakpane panels generated from the schema; mobileSheet.ts (bottom sheet
                 with peek / half / tall stops); hideUi.ts (H key, double tap, corner button);
                 io.ts (downloads, file picker, PNG capture)
src/camera/      controls.ts free-orbit camera (no pole lock), views.ts preset views as data
src/render/      renderer; lighting.ts DATA: lighting presets (ids mirrored in lightingIds.ts);
                 skinMaterial.ts (wrinkles, scales, fake subsurface); wrinkleMaps.ts;
                 quality.ts: quality levels + AutoQuality step-down logic (pure)
src/testApi.ts   window.__face automation surface used by scripts/snap.mjs
scripts/snap.mjs Playwright screenshot harness
tests/           Vitest
```

How a head is built: `latticeDir` (unit sphere, denser on the face) -> `canonical` (skull, jaw,
neck) -> sum of Gaussian deformers (brow, sockets, nose, cheeks, chin...) -> lip profile around
the slit -> inner-lip rings. Deformer weights are always computed from **canonical** positions, so
deformers are order-independent and landmarks do not depend on mesh resolution.

The mouth is a topological cut: vertices along one front-face row are duplicated into upper and
lower lip copies (`seam` = +1 / -1, corners = 2). Both copies sit at the same place when the mouth
is closed. Eye sockets are concavities, not holes; eyeballs and (Phase 3) eyelids are separate.

Adding an identity slider: add a `ParamDef` to `schema.ts`, then give it an effect in
`identityData.ts` (or `identity.ts` if it drives the skull, eyes, ears, lips or skin). The panel,
clamping and tests pick it up automatically; a test fails if a slider changes nothing.

Identity values are normalised (-1..1, 0 = default face; or 0..1). Slider effects must be
order-independent: multiplicative changes first, additive after. Topology is chosen on the
default skull and cached per resolution, so sliders never change vertex count.

Head scale grows the skull about the neck-top pivot; part meshes live in one group with the same
transform, and landmarks are reported in unscaled head space.

Sliders never move the camera. Preset views and Reset frame the head's current bounds. On screens
narrower than 700px the panel is a bottom drawer and the camera frames the face above it.

Rig rules (learned the hard way):
- Per-frame motion goes through `Head.applyPose(RigPose)` only. Identity rebuilds are separate.
- Skin vertices rotate about the jaw pivot by `angle * jawWeight` (not a linear blend). The pivot
  is below the ear, and the jaw glides forward as it opens, so the chin does not swing into the neck.
- Lower teeth, gums, mouth floor and tongue sit in `jawGroup` (origin on the hinge) and move
  rigidly. Teeth are placed from `mouthInfo.clearance` (rearmost skin z around the mouth), and a
  test asserts they are behind the skin at rest for random identities.
- An inside-out dark copy of the skin plus the palate/floor shells keep an open mouth from ever
  showing the background or the backs of the eyeballs.
- Eyelids are two hemispheres hinged on the eye's horizontal axis; `upperLidAngle` /
  `lowerLidAngle` guarantee the upper edge stays above the lower until fully closed.
- Cyclops is an identity flag: `landmarks.eyes` has one entry instead of two.

Expression rules:
- Per frame: skin = rest + sum(activation * sparse delta), then the jaw rotates it, then lids /
  gaze / tongue. `Head.applyExpression(evaluateExpression(values))` is the only entry point.
- AU fields are written for the LEFT side and mirrored. Landmarks are symbolic (`mouth`, `eye`,
  `brow`, `nose`) so they follow identity sliders. `layer: 'upper' | 'lower'` separates the lips
  (it reuses the jaw weight as lower-lip-ness).
- What reaches the evaluator each frame is `composeValues(animator.current, poseStore.values,
  aliveFrame)`: the animated emotion target, plus the manual sliders as OFFSETS (AU sliders run
  -1..1 and can cancel part of a preset), plus the idle layer. Exaggeration is a manual setting.
- Adding an emotion: one entry in `emotions.base.ts` or `emotions.nuanced.ts`. Keys: `AU12`
  (both sides), `AU12L` / `AU12R`, `blink`, `squint`, `jawOpen`, `gazeX`... The dropdown, tests
  and the snapshot sheet pick it up automatically.
- Anything that changes emotion settings in code must call `emotionChanged()` and refresh the
  pane. Snapshot mode snaps transitions and freezes alive mode; `__face.alive(seconds, untilBlink)`
  advances it deterministically for a screenshot.
- Exaggeration multiplies activations. Never fix an exaggeration artefact by clamping the slider:
  either give the AU a soft `limit`, or change the field so it cannot fold: use `squeeze` instead
  of a sideways `move` wherever skin could cross a line (lips over lips, brows over the midline),
  and `ownSide` so left + right channels cannot drag skin across the centre between them.
- Closed-mouth AUs move both lips together in y; only layer-specific moves away from the seam or
  in z are allowed (a test checks lips never cross up to 350%).
- Keep bulge fields broad and shallow; tall narrow ones become blades at 250%.
- Wrinkles: 8 procedural height patterns in 2 RGBA textures, blended in the skin shader through
  three's bump path with per-region, per-side weights. UVs are a projection of the DEFAULT face
  slid to follow the identity's eyes / brows / nose. Eyebrows are vertex colour, so they move with
  the brow AUs for free.

Randomizer and sharing:
- A generated face is `seed` + `kind` ('human', an archetype id, or 'chaos'). `generateIdentity`
  forks one RNG stream per parameter, so adding a slider never reshuffles existing seeds.
- Adding a humanoid: one entry in `archetypes.ts` (ranges over identity sliders). New body parts
  are identity sliders in the 'creature' group that default to 0 and are 0 on every human.
- Share links: `?seed=&kind=&params=id:value,...&emo=base~nuanced~intensity~blend`. `params` holds
  only what differs from the generated face. Everything decoded is clamped and validated. The
  address bar is rewritten (debounced) on every change.
- `npm run snap` ends each viewport with a share-link check: it builds a random creature with an
  expression, opens its link in a fresh page, and fails unless the render is pixel-identical.
  Anything that affects the picture but is not in the link (or not applied at startup) breaks it.
- Locks are per identity group plus 'expression'; they are UI state and are not shared.
- Generated values (faces, mutations, random expressions) are snapped to the slider step with
  `snapParam`. The panel rounds to the step when it displays a value; if generation were not
  already on the step, showing a face would change it and bloat its link with every slider.
- Refreshing the panel after a programmatic seed change makes the Seed box fire a change event.
  `seedEdited` ignores a seed equal to `appliedSeed`; without that, loading a preset regenerates
  the face from its seed and silently discards manual edits. Set `appliedSeed` wherever code
  sets `randomizer.seed`.
- Presets and exported files share one JSON format (`FaceFile`); loading goes through
  `parseState`, which sanitises like a URL. localStorage access lives only in `presets.ts` and
  never throws. `npm run snap` ends with a persistence check (preset, export / import, PNG,
  reload) that requires pixel-identical renders.

Performance rules (measured with `npm run snap -- --bench`; numbers are JS cost only):
- Posing must stay a few ms: about 2 ms at High on desktop, about 6.5 ms at Medium with the CPU
  throttled 4x. Before Phase 7's fixes it was 15 ms and 27 ms: the cost was Three's generic
  `computeVertexNormals` and `computeBoundingSphere` every frame. Use `normals.ts`; never call
  either of those per frame.
- AU channels are baked lazily (`bakeAuChannel`) the first time each is used after an identity
  rebuild, so identity sliders on a calm face pay nothing for expressions.
- Rendering is on demand (`needsRender`). Frame time is only sampled across consecutive
  rendered frames; `AutoQuality` steps down when the average is over budget (19 ms desktop,
  33 ms touch) and never steps back up. It is disabled in snapshot mode.
- The camera's bottom inset must be set exactly (no tolerance), or framing after a sheet
  animation differs from a fresh page and the share-link check fails by a sub-pixel.

## Conventions

- TypeScript strict. Geometry / expression / randomizer math is pure (no Three.js, no DOM) so it
  can be unit-tested; Three.js lives in `head.ts`, part files, `render/`, `camera/`.
- Tunable content is **plain data**: deformer stack, views, and later the parameter schema, AU
  definitions, emotion recipes and humanoid archetypes. Adding one should not need new logic.
- Left / right always means the character's left / right, not the viewer's.
- Any new user-facing action that changes the face gets a hook in `src/testApi.ts` and, if it is
  visually meaningful, a shot in `scripts/snap.mjs`.
- localStorage access is always wrapped in try/catch.
- No downloaded or copyrighted models or textures: everything is procedural.
- Performance budget: 60 fps desktop, 30+ fps Pixel 8. Rebuild identity only when identity
  parameters change; per-frame work must be sparse.
- Commit after each working phase. `snapshots/`, `dist/` and `node_modules/` are git-ignored.

## Status

- [x] Phase 1: scaffold, head mesh with mouth slit, camera, snapshot harness
- [x] Phase 2: identity deformers + Tweakpane panels (50 sliders)
- [x] Phase 3: eyes, lids, teeth, gums, tongue, mouth interior, jaw hinge; rig channels for jaw,
      tongue, gaze, blink (Phase 4 must re-check jaw angles beyond 0.55 rad under exaggeration)
- [x] Phase 4: FACS Action Units (22, with L/R), exaggeration to 350%, wrinkle maps, cheek bulge
- [x] Phase 5: emotion layer (8 base + 45 nuanced recipes), intensity, blend, transitions, alive mode
- [x] Phase 6: seeded randomizer, 9 humanoid kinds, horns / tusks / crest / scales, locks, share links
- [x] Phase 7: lighting presets, wet eyes, skin warmth, adaptive quality, bottom sheet, hide-UI
- [x] Phase 8: presets, JSON export / import, PNG screenshot, GitHub Pages workflow
      (workflow is committed; pushing and enabling Pages need the owner's go-ahead)

Remote: `origin` = github.com/mostlymirrors/face-simulator. Do not push or deploy without asking.
