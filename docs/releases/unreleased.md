# Unreleased

The latest published Windows development preview is `0.1.8` (`local-2.0`).
Changes after it, not yet released:

- **Fully local, no models.** Gemini (text edit, find by description, API key),
  MediaPipe detectors, the U²-NetP culling model, ONNX Runtime and the MI-GAN /
  LaMa / SAM retouch models are removed. Fonts are bundled. The desktop CSP allows
  only the application's own files and IPC. A key saved by earlier versions is
  deleted on start. Studio is desktop only; the web/PWA build is removed.
- **Retouch without models:** own multi-scale patch-based fill from the same photo,
  computed in a worker at native resolution.
- **Smart lasso without models:** edge-following segments by colour and position;
  a click offers Part / Object / Whole.
- **Culling from pixels for any camera or phone:** the optics lattice covers the whole
  frame without a subject mask; object outlines flag focus behind the subject for
  review (never rejection); a small lit object on black or dark object in a blown
  sky is no longer rejected for exposure.
- **Automatic selection:** 25 pixel criteria combined with weights learned from the
  photographer's own decisions per genre (K/X or an older shoot: originals against
  delivered folder). Selects N photos, one per series first, marks reasons, never
  changes a verdict. Leave-one-shoot-out on 29 shoots: AUC 0.53, a 2x selection holds
  283 of 779 delivered photos versus 260 by chance.

Verification of the current source (5 December 2026): TypeScript, 213 tests in 29
files and the desktop frontend build. No installer has been built from it.

## Archived development log before 0.1.7

The dated observations below describe development before publication. Statements
about an unpublished or uninstalled package are historical; use the release notes
above for current distribution and verification status.

Local development: application `0.1.7`, culling engine `local-2.0`.

14 November: optical sharpness (`local-2.0`). Blur radius in pixels measured at
straight, isolated edges on a bounded tile lattice over the whole frame plus a
denser lattice inside the detected object, independent of edge contrast and
texture. A sharp measured object removes texture-energy soft risks and vetoes
texture-based blur rejections; a soft object beside a sharp area is flagged
for review, never rejected; rejection needs every measured area blurred. New
**Output 100% / A4 print / Web** judges blur at the delivery size and only
rescores. The detail panel shows a blur map and values in output pixels.
Analysis uses two concurrent workers on machines with six or more threads.
Calibration set: 81/28/5 → 92/18/4; 18 published frames are all kept. Existing
analyses require remeasurement. See [culling](../culling.md#změny-local-20--14-listopadu-2026-optická-ostrost).
An unsigned Windows x64 NSIS installer has been built locally. These changes
have not been installed into the user's working application or
published. The published installer documented in this repository remains 0.1.6.

7 November: replace the culling-only WebGPU/Asyncify imports with standard
WASM assets, retaining one local worker thread. Use a preallocated Float64
noise buffer and native numeric sorting; sampled diagnostics remain exactly
equal. Sparse high-key/low-key subjects now require review instead of being
discarded as empty clipped frames. Original-scale structure also vetoes that
rule. Index series members once per render and scroll keyboard selections
into view. Existing automatic analyses require remeasurement; manual choices
remain authoritative. See [performance and verification](../culling-performance-2026-11-07.md).

- Automatically find salient objects using the bundled, SHA-256-pinned U²-NetP
  model. Measure up to twelve interior 128 × 128 source-pixel details without
  asking the photographer to mark a subject. Model and runtime assets stay local;
  no API key, runtime model download or photo upload is involved.
- Suggest rejection when consistently blurred automatic object measurements have
  enough usable evidence. Any sharp measured object detail vetoes this blur rule.
  Missing model evidence is visible as review. This does not identify eyes,
  expressions, photographic importance or the intended subject.
- **Use selection and open editor / Použít výběr a otevřít editor** confirms removal
  of rejected photos from the working set and continues to editing. Cancellation
  preserves the set; Undo restores removed photos and their culling metadata.
  Original files on disk are never removed by this action.

- Mark up to four important native-size details per photo. Every selected detail
  contributes: a sharp background or another selected region cannot rescue a soft one.
- Copy region positions to the photos open in comparison. Matching source sizes,
  region sizes, positions and visual content are required for regional series ranking.
  A relative blur rejection also needs independent soft candidate evidence and
  a sharp, quiet reference. Region copying does not track subjects.
- Select intent for the set or override individual photos: standard, selected-detail
  priority, intentional motion, creative freedom or stacking. Intentional motion
  excludes blur from scoring/rejection; creative and stacking modes disable automatic
  rejection and grouping. Stacking sets and artistic intent are not detected automatically.
- Distinguish technical-defect rejection suggestions from verified identical copies.
- Manual decisions, selected regions and individual intent survive reruns/profile
  changes. Existing automatic results require a fresh analysis; manual choices stay authoritative.
- Culling remains local. The model finds salient regions, not semantic subject
  classes. Photographic accuracy across real genres remains unverified. Technical
  region measurement and comparison use original implementation principles
  discussed in the [research review](../culling-research-2026-10-31.md).
  Model attribution and its license are bundled with the application.

Usage: [Czech culling guide](../culling.md). Regression checks include
`node scripts/culling-regions-smoke.mjs`, `node scripts/culling-local-smoke.mjs`
and `node scripts/culling-inspection-smoke.mjs` against a loopback Vite server on port 3100.

Verification on 1 November 2026: TypeScript and all 234 tests in 29 files passed.
Web/PWA and desktop frontend production builds passed. The preceding region worker/UI
check passed native-size blur evidence, multiple selected details, matched-region
series ranking, four-region limits, copying/removal, individual intents and manual
priority across reruns/profile changes. The existing culling and original-viewer
browser checks also passed, with zero culling external requests or page errors.
The automatic-selection browser check also passed object-detail measurement,
blur and identical-copy suggestions, cancelled and confirmed editor handoff,
Undo restoration and unchanged fixture hashes, with zero external culling
requests and page errors.

The initial Windows Auto QA build stalled during local-model initialization.
The culling model now uses one WASM thread inside its existing background worker
to avoid nested pthread workers on the packaged WebView2 origin. The rest of the
editor's model configuration is unchanged.

The repaired Windows Auto QA executable and the standard 0.1.7 executable both
passed the automatic-selection check using separate verified WebView2 profiles.
The final web production build passed the same check. This covered automatic object measurement,
blur and identical-copy rejection, cancelled and confirmed native dialogs, editor
handoff, Undo restoration of scores, decisions and explanations, and unchanged fixture hashes. External culling requests
and page errors were zero. This is a local Windows runtime check, not clean-machine
installation or cross-genre photographic accuracy. The NSIS installer was packaged
successfully; it has not been installed or published in this session.

A stored full automatic-model audit of 251 RAW previews measured automatic
regions in 246 images, with no unavailable-model results: 196 keep, 40 review,
15 reject. All source hashes were unchanged, with zero external culling requests
or page errors. These are one unlabelled set's suggestions, not an accuracy metric.

A pure replay of the stored 251-image RAW-preview measurements preserved all
scores/decisions with standard intent and no selected regions. Three RAW files
were also read again: manually selected regions changed a previously kept soft
detail to review, with rejection suggested under explicit detail priority; another
measured sharper selection remained keep. Those three source hashes were unchanged.
Private reports remain in ignored `output/playwright/`. Region size and placement
affect results; these examples are not photographer-labelled cross-genre accuracy.
The application's startup font request was blocked separately during the real-file
probe; no image data or culling requests left the loopback test environment.

Clearing the working set and its history is included in [0.1.6](0.1.6.md).
Retouch model reuse and response fixes are included in [0.1.5](0.1.5.md).
Adaptive retouching, clone/heal, full originals and culling local-1.6 were added
in [0.1.4](0.1.4.md). Older releases retain their original behavior.
See the [documentation index](../README.md) for current guides.
