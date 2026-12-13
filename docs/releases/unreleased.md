# Unreleased

## 0.2.0 · APEX development build

The last published preview documented here is [0.1.9](0.1.9.md). This branch builds
an unsigned Windows installer. Installation and public distribution are separate steps.

### Výběr

Po analýze otevři Director. Šipky nahoru a dolů přepínají momenty, šipky doleva a doprava
procházejí snímky. Myší nad fotkou posouváš detail. C otevře porovnání až čtyř záběrů,
Z detail. K ponechá, R vrátí ke kontrole a X vyřadí. Tlačítko Upravit vybrané vytvoří
pracovní sadu jen z ručních K. Zpět v editoru obnoví předchozí sadu. Hvězdičky v celé
sadě jsou samostatné návrhy. Před předáním projdi i technicky vyřazené fotky.

The technical verdict engine remains local-2.0. Director orders frames using capture
time, existing series and coarse luminance change. A 32 × 32 block displacement estimate
adds a small sports/motion bonus. Camera pans can also produce this signal. The score
gap is a heuristic, not a probability. K/X profile learning gives priority to pairs
within a moment. After the first pick from each moment, extra places go to the
highest remaining scores across all moments. The strip stays chronological.
Folder learning matches unique source stems, including `edited_`, `autopilot_`
and prefixed variants such as `Web_edited_`. Multiple variants count once.
Contact sheets are skipped. Ambiguous source names or unmatched files stop learning.
Use one original format and a matching output folder.

### Editor a výstupy

F skryje panely, Esc je obnoví. Rozložení ukládá šířku panelu a velikost pásu náhledů.
Ve Windows lze otevřít samostatný náhled. Zebra zvýrazňuje ořez kanálů v náhledu.
RGB používá tři body jasové křivky a samostatné korekce středních tónů kanálů.
HSL upravuje jedno zvolené pásmo. Lokální světlo kombinuje radiální filtr a svislý
přechod. Sjednocení odhaduje jas, kontrast a barevné rozdíly ze zmenšenin celé sady.

RAW se vyvolává jednotlivě na vyžádání. LibRaw běží v místním workeru, používá
matici fotoaparátu a 16bitový mezivýsledek. Další editace pracuje s 8bitovým PNG.
Opakované vyvolání po potvrzení nahradí předchozí retuš a pixelový ořez.
Nové tahy se ukládají jako PNG vrstvy. Jejich krytí lze změnit nebo je odebrat.
Pozdější vrstvy uchovávají vzorky z okamžiku vzniku. Režim tenkých linií omezuje
rekonstrukci na kontrastní linie uvnitř ručního tahu a vyžaduje kontrolu.

Dávka obsahuje základní výstup a vybrané varianty s předponami ve stejné složce.
Změna poměru stran znamená středový výřez z plného záběru. Původní EXIF se nekopírují.
Kontaktní arch má do 30 snímků na stránku. Pozastavení platí mezi položkami během
aktuální relace. Windows vytváří dávkové soubory výhradně pod volnými názvy a kontroluje
zapsané bajty. Při chybě zůstávají dokončené soubory ve složce.

### Verification

Run `npm run typecheck`, `npm run test:run`, `npm run build:desktop` and
`node scripts/apex-smoke.mjs [local-raw-file]`. The smoke runs in isolated Chromium.
Run `node scripts/moment-audit.mjs shootA shootB` with RAW and JPEG subfolders for
an aggregate, leave-one-shoot-out check. The audit uses the Sport profile, standard
intent, full size and automatic strictness. It shares the app's series grouping,
duplicate verification and rescoring. Training uses the other shoot's delivered
photos as positive examples and compares pairs within moments where possible.

On 13 December 2026 the two sports sets gave these results at twice the delivered count.

| Frames | Shortlist | Delivered photos found | Expected by chance across all frames | Delivered photos excluded by technical filter |
|---:|---:|---:|---:|---:|
| 146 | 46 | 7 of 23 | 7.25 | 4 |
| 81 | 32 | 6 of 16 | 6.32 | 4 |

This small check shows no advantage over random selection at this cutoff. Review
technical rejects before delivery. The earlier 29-shoot evaluation used a different
procedure. No photographs, paths or filenames are part of the report.

Windows checks used an isolated WebView2 profile. The export check verified cancelled
save, JPEG, PNG, web variants, contact sheet, preservation of a colliding file,
original hashes and a visible 128 × 96 image in the secondary window. A separate
native check developed one CR2 and verified its original SHA-256. Physical monitor
placement, other cameras and a clean-machine installation remain unverified.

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
