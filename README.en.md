**[Česky](README.md) · [English](README.en.md) · [MIT](LICENSE)**

<div align="center">
  <img src="public/brand/readme-logo-en.png" alt="FrameMind" width="440" />
  <h1>FrameMind Studio</h1>
  <p>A local Windows photo studio: import, select, adjust, retouch and export</p>
</div>

FrameMind Studio is an open-source application run locally on your own computer.
[Download FrameMind Studio 0.3.0 for Windows x64](https://github.com/Lukedaca/framemind-studio/releases/tag/v0.3.0) · [Release notes and SHA-256](docs/releases/0.3.0.md)

Director groups related shots. Press K to keep a frame, R to review it or X to reject it.
**Edit selected** opens your manual picks. Import and culling use the embedded JPEG in RAW
files. The editor can develop supported originals with LibRaw into an 8-bit sRGB copy
as bright as the camera preview. The source file stays intact.

Overview gives the full width to photo import or the current set. Drop photos directly onto it. A single photo opens in the editor and a batch opens in
selection. **Check suggestions** prioritises uncertain frames and suggested rejects while
skipping manual decisions.

Retouching can remove things and add them. **Add** takes an object from this or another photo;
draw a frame around it.

**A personal style for each shoot**

Save a named set of sliders and apply it to selected photos or just your manual K picks. Crops, retouching and masks stay with each frame. Brush, radial and linear masks adjust exposure, saturation, temperature and sharpness. Reduce luminance and colour noise independently.

After developing a RAW, export the current frame directly from the original as a 16-bit PNG. The preview stays 8-bit. Disable watermark, retouching and legacy blur for 16-bit output. Export a separate XMP file with description, creator, rights, city, keywords and rating.

![Director in FrameMind Studio 0.3.0](demo-screenshots/studio-v030-20261227-director.webp)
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

**A client release is not available yet.** The 0.3.0 package on
[GitHub Releases](https://github.com/Lukedaca/framemind-studio/releases/tag/v0.3.0) is an unsigned
development preview. Do not distribute it to clients. Windows may show SmartScreen
or block installation; disabling protection is not part of the installation instructions.

Users do not need Git, Node.js or Rust. The installer includes an offline WebView2
installer for computers without the runtime, making it about 303 MB.
Installation is per user, with shortcuts and standard uninstallation.
Preparing a client release requires a trusted publisher signature. Signing verifies
file origin and integrity; it does not guarantee immediate SmartScreen reputation.
[Microsoft's explanation](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation).
macOS and Linux packages have not been built or verified.

Build, storage and verification details: [docs/desktop.md](docs/desktop.md).
[What's new in 0.3.0 (Czech)](docs/releases/0.3.0.md) · [Previous preview 0.2.8](docs/releases/0.2.8.md)

[Fifteen screenshots](demo-screenshots/README.md) show the 0.3.0 interface in Chromium with public sample photographs.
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
| Culling | Director, photo-by-photo review, contact sheet, 1:1 detail, comparison of up to four frames, K / R / X |
| Adjustments | One searchable panel, RAW development, histogram, RGB curves, HSL, local light, clipping warnings, reference matching and secondary preview |
| Retouching | Clone, heal, smart lasso, adding an object from another photo and individual layers with adjustable opacity and removal |
| Export | JPEG or PNG, optional JPEG variants, watermark and contact sheet. Windows batch export keeps existing files and verifies writes |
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
go to review; when nothing else in the frame is fully sharp, Studio suggests rejecting them.
A main subject clearly softer than its surroundings is judged the same way.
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
0 fits the image, 1 sets 100%, and Esc closes the viewer. During culling, RAW files
display their embedded JPEG. Develop the original separately in the editor.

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

Repeated runs reuse the completed measurements saved with the photos, including
after cancellation and after a restart. `Remeasure all` bypasses them. A file that
is imported again is measured again; matching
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
- Shots repeating the same moment are suggested for rejection and the better frame stays. How many go
  follows from capture time and image similarity; there is no quota. Without a capture time, the image and file number decide.
- A rejected repeat is shown next to the frame that stays; **P** swaps them.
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

### Wrong rejection limit

In **Auto**, Studio can learn from your older shoots how strictly it may reject soft photos
without exceeding a chosen share of delivered photos (0.5–3%). Only counts are stored.
[Method and measurements (Czech)](docs/culling.md#limit-chybných-vyřazení)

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
file name). Director prioritises one frame per moment and fills remaining places by score.
Stars mark suggestions. Your K/R/X choices take priority. Profiles stay on your computer.

On two sports shoots (227 frames), the 78 suggestions included 13 of 39 delivered photos.
Random selection would average 13.6. The technical filter excluded eight delivered photos.
Review rejected frames before delivery. [Method and limits](docs/releases/0.2.0.md)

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
The selection edge can be softened.

**Add** takes an object from this or another photo in the set. Draw a frame around it and the
outline is computed from colour, edges and sharpness. A stroke adds a part, Alt + stroke removes
one. Move, scale or rotate the object; Studio matches light, colour, sharpness and grain to the
new place and carries a shadow over when it finds one on even ground. In front of a crowd or a
background of the same colour the outline usually needs a few corrections. Studio cannot create
something that is on no photo.

**Show edited areas** marks where retouching changed the photo and how much of it.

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

- RAW development uses a 16-bit intermediate and an 8-bit sRGB working copy. Developing again recomputes retouch strokes and moves the crop with the image; Studio asks first when the photo position cannot be verified.
  Files without a usable embedded JPEG may fail to import.
- Studio has no user accounts, server storage or sync between devices.
- Version 0.3.0 passed type checking and 332 tests in 41 files. [Verification scope (Czech)](docs/releases/0.3.0.md)
- Clean Windows installation and accuracy across genres and cameras remain unverified.
- Model-free retouching has not been verified on every kind of scene; large complex areas may need manual finishing.

Historical audit and implementation record: [docs/culling-local-audit.md](docs/culling-local-audit.md).
Older files in `docs/plans/` are proposals, not confirmation of current features.

## Contributions and license

Bug reports, changes and validation: [CONTRIBUTING.md](CONTRIBUTING.md).
Maintainer: [CONTRIBUTORS.md](CONTRIBUTORS.md).
Source code is licensed under [MIT](LICENSE). Dependencies have their own licenses;
the bundled fonts are under the OFL-1.1 license.
