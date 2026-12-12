**[Česky](README.md) · [English](README.en.md) · [MIT](LICENSE)**

<div align="center">
  <img src="public/brand/readme-logo-en.png" alt="FrameMind" width="440" />
  <h1>FrameMind Studio</h1>
  <p>A local Windows photo studio: import, select, adjust, retouch and export</p>
</div>

FrameMind Studio is an open-source application run locally on your own computer.
Development version 0.2.0 adds [Director, darkroom controls, retouch layers and delivery profiles](docs/releases/unreleased.md).
Import and culling use the embedded JPEG. The editor can separately develop supported
originals through LibRaw into an 8-bit sRGB working copy. The published 0.1.9 selection
results below describe the previous ranking implementation.
GitHub hosts the source, backup and contributions; the application is not deployed.
The author and maintainer is [Lukáš Drštička (Lukedaca)](https://github.com/Lukedaca).

**Everything runs on your computer:** Studio uses no machine-learning models, cloud
services or API keys. Culling, automatic selection, retouching and the lasso are own
algorithms working from the photo's pixels; fonts are bundled. The application does
not connect to the internet; its content security policy allows only its own files.
This applies from release 0.1.9; earlier installers still contained models and two cloud editor features.
Details: [Connections and data](#connections-and-data).

## Install on Windows

The desktop version uses **Tauri 2, Rust and Microsoft WebView2**. The React
interface runs in a dedicated application window. The installed application
does not require Vite, a terminal or an external browser.

**A client release is not available yet.** The 0.1.9 package on
[GitHub Releases](https://github.com/Lukedaca/framemind-studio/releases/tag/v0.1.9) is an unsigned
development preview. Do not distribute it to clients. Windows may show SmartScreen
or block installation; disabling protection is not part of the installation instructions.

Users do not need Git, Node.js or Rust. The installer includes an offline WebView2
installer for computers without the runtime, making it about 302 MB.
Installation is per user, with shortcuts and standard uninstallation.
Preparing a client release requires a trusted publisher signature. Signing verifies
file origin and integrity; it does not guarantee immediate SmartScreen reputation.
[Microsoft's explanation](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation).
macOS and Linux packages have not been built or verified.

Build, storage and verification details: [docs/desktop.md](docs/desktop.md).
Published development release: [0.1.9 — fully local, no models, automatic selection](docs/releases/0.1.9.md).
Previous: [0.1.8 — adaptive strictness, optical defect rejection and darkroom UX](docs/releases/0.1.8.md).

[0.1.8 interface screenshots](demo-screenshots/README.md) show the working-set overview,
photo-by-photo review, whole-set Contact Sheet grid, comparison and editor. These are browser
captures of the same source; they do not replace native Windows runtime verification.
Includes adaptive retouching, clone and heal brushes, full originals and manual subject selection.
Documentation index: [docs/README.md](docs/README.md).

## Develop and run from source

You need Git, Node.js 22 and npm. CI also uses Node 22.

```bash
git clone https://github.com/Lukedaca/framemind-studio.git
cd framemind-studio
npm ci
npm run dev
```

Open the address printed by Vite, usually **http://127.0.0.1:3000**.
The development server listens only on `127.0.0.1`.

```bash
npm run typecheck
npm run test:run
npm run build:desktop
```

Studio is a desktop application only; there is no web build or PWA.
`npm run dev` is only for developing the interface in a browser.
GitHub Actions checks types, tests and the desktop frontend build. A separate Windows
workflow builds an artifact labeled `UNSIGNED-DEVELOPMENT-ONLY` and checks that
client release verification rejects it. Neither deploys the application.

Culling requires Web Workers, `createImageBitmap` inside a worker and
`OffscreenCanvas`. Without them, analysis reports an error rather than moving
heavy processing to the main thread.

Desktop builds also require Rust stable, MSVC C++ tools, the Windows SDK and WebView2.
See the [desktop guide](docs/desktop.md).

```bash
npm run desktop:dev
npm run desktop:build
```

The installer is written to `src-tauri/target/release/bundle/nsis/`.
`npm run build:desktop` only builds the frontend into `dist-desktop/`, not an installer.

## Current features

| Area | Current behavior |
|---|---|
| Import | JPEG, PNG, WebP; supported RAW extensions use an embedded JPEG preview |
| Culling | Optical edge/motion blur measurements from pixels without a model, focus-behind-subject check, batch-adaptive strictness (`Auto` / Conservative / Balanced / Strict), automatic selection by criteria weighted from your own decisions, photo-by-photo review or whole-set Contact Sheet grid, 1:1 originals, up to four-frame comparison and K / R / X |
| Adjustments | Histogram-based auto adjustment, sliders, crop and apply-to-whole-set sync |
| Local retouching | Fill from the same photo's pixels, clone, heal, smart lasso by colour and edges, variant comparison; no models |
| Export | JPEG / PNG, quality, size and watermark; one photo or the set |
| Projects and clients | Local CRM and a local preview of a project's selected photos in the application profile; nothing is published |
| Interface | Czech and English; Windows desktop |

Adjustment previews are lossless PNGs with a maximum long edge of 1600 px.
Rendering runs in a worker and slider changes reuse the decoded photo;
intermediate requests are discarded. A bounded main-thread fallback is available
when workers are unsupported. Preview and export share the same rendering pipeline,
while export retains the selected resolution of the original photo. The working
preview is not a 1:1 inspection of the original image detail.

Adjustments, auto adjustment, cropping, retouching and restoring the original
share Undo/Redo history. One slider gesture is one step; up to 60 steps are kept
in each direction. Projects and the current workspace persist locally with image
copies and history across sessions. “Saved locally” confirms a completed write;
failed saves can be retried. Imported originals on disk are never overwritten.

Desktop exports use system dialogs for saving one photo or selecting a batch folder.
The web development version uses the File System Access API when available;
otherwise, individual files are downloaded through the browser.

## Starting fresh and clearing the photo set

Studio restores the last working photo set and its history at startup (returning to culling when selection is still unfinished).
When importing into an active set, you can choose **Add to current set** or **Start new set (replace)**; the dashboard **New photo set** action preselects replace.
To clear the workspace completely, choose **Clear photo set** below
the workflow in the left sidebar and confirm. Studio returns to an empty import
screen and discards this workspace's Undo/Redo history. Export work outside a
saved project before clearing it.

Saved projects, clients and original files on disk are kept. An open project is
detached from the workspace; its photos can be reopened through Projects.
Clearing discards only local image copies that no saved project or its history
needs. Cancelling the confirmation changes nothing.

Wait for **Saved locally** before closing. If saving fails, choose **Retry**;
until the write succeeds, restarting may restore the last successfully saved state.

## Local automatic culling

Analysis runs in dedicated workers, with at most two concurrent lanes. It measures a preview
whose longer side is at most 768 px: luminance distribution, clipped highlights,
shadows, contrast, and detail, noise and directional blur indicators.
EXIF is read from the original input when available. You select a profile manually;
it changes technical score weights rather than analyzing image content.

Larger sources use up to nine fixed, unscaled 384 × 384 px samples and up to four
detail-guided samples outside the original grid. Without manual or automatic regions,
scores and series references use fixed positions; extra sharp detail can veto
rejection and require review. Samples are processed sequentially. This does not
identify subjects by itself, and important detail can still be missed.

Engine **local-2.0** works without a model and the same way for JPEGs, phone exports and
the embedded preview of any brand's RAW; it does not read brand focus metadata. It measures
edge blur in pixels on a lattice of 128 × 128 px tiles across the frame (12 along the long
side) for the chosen output (100% / A4 print / web). Object outlines show when focus landed
behind the main subject: an outline carries the blur of the object in front. Such frames
go to review, never to rejection.
It adds batch-adaptive strictness (**Auto / Conservative / Balanced / Strict**), directional
motion blur and back-focus rejection, optical series ranking, queue filters and EXIF strip in
photo-by-photo review, 1:1 loupe centered on the subject (`Z`), blur map (`M`), series
comparison (`C`) and a clean Contact Sheet light-table grid.
Manual marking is optional. The automation does not recognize eyes or decisive moments
and can miss important detail. Release 0.1.8 found objects with a bundled U²-NetP model instead; it has been removed. The previous 0.1.7 installer introduced the **local-2.0** baseline.
[Release 0.1.8](docs/releases/0.1.8.md) and [0.1.7](docs/releases/0.1.7.md) also include four manual regions,
verified regional comparison and per-photo intent. **Use selection and open editor**
confirms removal of rejected photos from the working set and continues to editing.
**Undo** restores photos, scores, decisions and explanations. Disk originals are kept.
After measurement, **Photo by photo** opens. K/R/X saves a choice and advances;
repeating a choice keeps it set. Arrows navigate all photos and the queue selects
a photo directly. The final decision opens a summary; **Review again** preserves
choices. **Detail 1:1** opens the original at 100%. **Deliver as** in the header
rescores for 100%, A4 print or web without remeasurement. **Whole set** opens the
grid, profile, intent and comparison controls.
Click a photograph in the grid to open the whole
original image file without another conversion or compression. Select up to four
frames with `+` for comparison. The initial view fits the entire frame; 100%, 200%
and 400% reveal detail. Scroll to zoom and drag to pan. The 100% scale accounts
for display pixel density. K/R/X change the active frame's manual choice,
0 fits the image, 1 sets 100%, and Esc closes the viewer. RAW still displays
its embedded JPEG rather than developed sensor data.

In comparison, **Mark the main subject** lets you select a 128 / 256 / 384 px
region. Up to four regions are supported, including copying their
positions to compared photos. Original-scale detail contributes to the score;
uncertain detail requires review. Selected-detail priority permits rejection
suggestions for strong measured blur. Intentional motion, creative freedom and
stacking have separate policies described in the guide. The automation estimates the main
subject from sharpness and outlines, not photographic intent or the correctness of the main subject.
A redundant copy requires identical decoded JPEG/PNG pixels or a SHA-256 match
of original RAW bytes; a similar preview is insufficient. Conflicting detail
measurements at two scales add a review reason, never a sole rejection reason.

Step-by-step instructions and shortcuts: [local culling guide (Czech)](docs/culling.md).

Repeated runs in the same application session reuse completed measurements of
the exact same input Blobs, including after cancellation. `Remeasure all` bypasses
this cache. Rehydrated files in a new session require new measurement; matching
names, sizes or timestamps never establish content identity. Relative series
comparisons use 1:1 evidence only when sufficient and source dimensions match.
Downscaling must not conceal severely soft original detail: rejection additionally
requires independently weak candidate detail, low noise and a sharp reference.
A sharp candidate sample vetoes that suggestion. Grouping reuses pair evidence already
collected instead of computing all of the same comparisons again.

- The 0–100 score shows its weighted contributions. It is not a probability of photo quality.
- Similarity uses image structure, colors and hashes. Series also use capture time
  or filename sequence. Grouping may miss similar images, especially in large
  sets with bounded candidate searches. Small camera translations are compensated
  for series comparisons; an aligned match alone does not establish a duplicate.
- Automatic suggestions include **keep**, **review** and **reject**. Reject suggestions
  have a specific reason: an almost empty clipped preview, a redundant near identical
  frame, substantially weaker detail than a stronger frame in a verified series,
  or widespread soft detail in informative 1:1 samples without an observed sharp patch.
- **K** = keep, **R** = review, **X** = reject.
- Manual choices survive reruns and profile changes.
- Choosing a series representative preserves the other images' manual decisions.
- Removing rejected images requires confirmation and removes them from the application set.
  Original files on disk are not deleted.
- A run can be stopped; completed measurements remain available.

Preview metrics do not assess eyes, expression or decisive moments. The directional indicator does not prove motion blur.
The new automatic path was checked on a local set of 251 RAW files and sharp /
artificially blurred portrait, animal and product controls. This does not establish
accuracy across genres and cameras; see the 0.1.7 release notes for evidence and limits.

RAW analysis measures the embedded JPEG, not sensor data. Camera processing affects
those measurements. Older automatic results require fresh analysis; manual choices take precedence.

### Automatic selection

The **Automatic selection** panel in culling selects a chosen number of photos. It does
not decide by one property: it combines 25 criteria from pixels (subject separation and
sharpness, light, colour, composition, skin area, figures in the scene). The ideas come
from the photo-assessment literature (Ke et al. 2006, Luo & Tang 2008, Hasler &
Süsstrunk 2003, Kovač et al. 2003); the implementation is original.

Criterion weights are learned only from that photographer's decisions, separately per
genre: within one shoot, a picked photo is compared with one passed over (pairwise
ranking, inspired by Yeh et al. 2010). It can learn from your K/X choices or from an
older shoot (a folder of originals against the folder of delivered photos, matched by
file name). Selection takes one photo per series first, a second only afterwards.
Selected photos show a star and the criteria that decided. It never changes a K/R/X
verdict and rejects nothing. The profile is stored in the application's local profile:
weights only, no photos or file names.

The selection is a guide for now. On an archive of 29 shoots (5,556 photos, 779
delivered), each shoot ranked by a profile learned only from the others, a selection
twice the delivered size held 283 delivered photos against 260 by chance (AUC 0.53).

## Local retouching

**Brush retouching** rebuilds the painted area from pixels of the same photo: it searches
for similar patches of texture at several scales and assembles the fill from them. No
model runs and nothing is downloaded. It runs in a worker at native resolution; very
large areas are computed downscaled and receive grain matched to their surroundings.
**Clone** copies actual texture from a source selected with Alt + click.
**Heal** transfers fine texture while adapting its color to the destination.
**Match surrounding color** toggles conservative color matching at the mask edge.

**Smart lasso** splits the photo into segments by colour and edges. A click merges the
segments around it and offers **Part / Object / Whole**; another click adds, Alt + click
subtracts. The lasso does not recognize objects; it follows colour and outline boundaries.

Distant parts of a mask receive separate crops instead of sharing one downscaled
region. Nearby parts with overlapping surroundings are merged; processing is
bounded to 16 regions. **Retouch context** sets how far the fill may look for
material: balanced, fine detail from close by, or a wider surrounding.
**Compare variants before applying** prepares up to three variants of the same mask.
Only the selected result changes the photo, as one history step; Cancel and Escape
leave it unchanged. Identical variants appear only once.

Retouch working copies use lossless PNG, so repeated strokes do not add JPEG
compression. JPEG remains available for the final export. Working PNGs can take more
space than the original JPEG. Neither the lasso nor the fill guarantees exact outlines
or fill quality; large areas of a complex scene may need another stroke or cloning.
Performance depends on the device, browser and execution path.

## Connections and data

| Feature or resource | Connection / storage |
|---|---|
| Culling and automatic selection | Own algorithms in a worker, no model, network or key |
| Retouching and smart lasso | Own algorithms in a worker, no model, network or key |
| Interface fonts | Bundled (Inter, Manrope, Geist Mono, OFL-1.1 license); nothing is downloaded |
| Automatic selection profile | Application's local profile (localStorage); criterion weights per genre only |
| Projects, clients and current workspace | IndexedDB in the local profile; images, adjustments and history, without cross-device synchronization |
| Development dependencies | `npm ci` and the first Rust build download dependencies; installed users do not need them |

The desktop content security policy (`src-tauri/tauri.conf.json`) allows connections
only to the application's own files and its IPC. No API key is needed anywhere; a key
saved by earlier versions is deleted on start.

The local profile **is not an independent photo backup**. IndexedDB stores image
copies separately from settings; slider changes do not rewrite image bytes.
Keep originals on disk and export results. Clearing profile data removes local
projects and stored image copies; a different host or port uses different storage.
Legacy `localStorage` JSON is kept intact and its metadata is read. Image bytes
that JSON never contained must be reimported; the affected project shows a notice.
Gallery preview is not a public photo-hosting service.

Desktop has a separate WebView2 profile under `%LOCALAPPDATA%\cz.framemind.studio\`.
Existing browser data is not migrated automatically. The new frontend uses the
same local IndexedDB storage. Workspace recovery was verified in isolated Chromium.
The local update to 0.1.6 preserved all 346 existing IndexedDB/localStorage files
before opening the updated application. A separate installed-app check verified
clearing, a complete process restart and preservation of a synthetic saved project;
it did not audit recovery of every existing project. Deleting application data
is a separate uninstall option.

## Limitations and verification

- RAW import extracts a preview; it does not perform demosaicing or full RAW development.
  Files without a usable embedded JPEG may fail to import.
- There are no user accounts, server storage or synchronization.
- Release 0.1.8 verification (21 November 2026): TypeScript (`tsc --noEmit`), 277 tests across 32 files, web/PWA and desktop frontend builds, ten current-interface browser captures (with zero page errors) and local Windows NSIS packaging ([release 0.1.8](docs/releases/0.1.8.md)).
  Earlier browser and native Windows executable checks remain documented in [release 0.1.7](docs/releases/0.1.7.md) and [0.1.6](docs/releases/0.1.6.md). Clean Windows installation remains unverified.
- Synthetic checks and local photo sets do not establish general accuracy across
  genres, cameras and RAW files.
- Release 0.1.9 verification (5 December 2026): TypeScript, 211 tests across 28 files, the desktop frontend build
  and local Windows NSIS packaging ([release 0.1.9](docs/releases/0.1.9.md)). Automatic selection, retouching
  and the lasso were not exercised in the installed application.
- Model-free retouching has not been verified on every kind of scene; large complex areas may need manual finishing.

Historical audit and implementation record: [docs/culling-local-audit.md](docs/culling-local-audit.md).
Older files in `docs/plans/` are proposals, not confirmation of current features.

## Contributions and license

Bug reports, changes and validation: [CONTRIBUTING.md](CONTRIBUTING.md).
Maintainer: [CONTRIBUTORS.md](CONTRIBUTORS.md).
Source code is licensed under [MIT](LICENSE). Dependencies have their own licenses;
the bundled fonts are under the OFL-1.1 license.
