# Contributing to FrameMind Studio

[Český návod](README.md) · [English guide](README.en.md) · [MIT license](LICENSE)

FrameMind Studio is maintained by Lukáš Drštička (Lukedaca). Contributions are
welcome through GitHub issues and pull requests. The application runs locally;
changes must not introduce automatic application deployments.

## Report a problem

Include the steps to reproduce, expected and actual behavior, application version
and desktop/browser mode, browser/version where relevant,
operating system and relevant console errors. For import problems, describe the
file type and camera model if known. Share a minimal sample only when you have
permission to publish it. Do not put API keys, client details or private photos
in public issues.

Describe whether a culling problem concerns measurement, grouping or your manual
decision. A low technical score alone does not prove that the photo is unusable.

## Work on a change

Use Node.js 22 and install the locked dependencies with `npm ci`.
Create a branch or fork, keep the change focused, and update both READMEs when
user-visible behavior changes.

```bash
npm run typecheck
npm run test:run
npm run build:desktop
```

If automatic worker parallelism exceeds available memory on Windows, run
`node node_modules/vitest/vitest.mjs run --maxWorkers=2` instead of `npm run test:run`.

CI runs these checks on pushes to main and pull requests. It verifies a build,
without deploying the application. Explain additional browser or real-image
checks in the pull request; distinguish completed checks from unverified behavior.

For native changes, build and exercise the Windows installer with
`npm run desktop:build`; requirements and optional WebView smoke checks are in
[docs/desktop.md](docs/desktop.md). Windows CI builds an installer artifact and
does not publish a release or deploy anything. Keep `Cargo.lock` committed.
Use and await `confirmAction` for confirmations. It selects the public Tauri
dialog API in desktop mode and browser confirmation during browser development.

## Preserve local boundaries

Studio is fully local and desktop only. Do not add machine-learning models
(downloaded or bundled), cloud services, API keys, remote inference or usage
tracking. Culling, automatic selection, retouching and the lasso are own
algorithms over the photo's pixels; ideas from published research are welcome,
copying or reverse-engineering other products is not. Culling must work from
pixels for any camera or phone; do not add brand-specific metadata readers.
The desktop CSP allows only the application's own files and IPC; keep it that way.

Culling is deterministic. `tests/cullingBoundary.test.ts` guards its import graph.
Keep preview limits visible. Preserve manual choices across reruns and profile
changes, require confirmation for set removal, and leave original disk files intact.
Automatic suggestions may include keep, review or reject with an explained technical reason.
Preserve manual decisions; removing rejected images from the set still requires confirmation.

Automatic selection only orders and marks photos; it must never change a K/R/X
verdict or reject anything. Its profile stores criterion weights only, never photos
or file names. Report its accuracy as measured on real shoots, not as a promise.

## Optional browser smoke check

The scripts are separate from `npm run test:run` and from CI. Playwright is a
locked development dependency installed by `npm ci`; it is not needed by users
of the packaged application. For an optional local check:

```bash
npm ci
npx playwright install chromium
node node_modules/vite/bin/vite.js --port 3100 --strictPort
```

In a second terminal:

```bash
node scripts/culling-local-smoke.mjs
node scripts/culling-inspection-smoke.mjs
node scripts/culling-regions-smoke.mjs
node scripts/culling-focus-smoke.mjs
```

`node scripts/culling-keep-share-smoke.mjs` uses the same server and checks the share of the set to keep.
`node scripts/culling-safeguard-smoke.mjs` uses the same server and checks learning
from an archive.

`node scripts/insert-object-smoke.mjs` starts its own server and checks adding an
object from another photo: outline, placement, layer, Undo and restart.

For automatic measurements and editor handoff, run
`node scripts/culling-automatic-smoke.mjs <sharp-image> <known-blurred-image>`.
Use public or synthetic fixtures from unrelated scenes: two identical sharp
copies exercise duplication independently from the blurred-image case. The check
covers blur/copy suggestions, cancelled and accepted confirmation, editor handoff,
Undo restoration of scores/decisions/explanations, source hashes and zero external
culling requests. `CULLING_SMOKE_URL` selects a production preview.
`DESKTOP_SMOKE_CDP` and `DESKTOP_SMOKE_PID` attach to an owned native instance;
verify its separate profile first, as described in the Windows guide.

The script uses synthetic photos and writes results to ignored
`output/playwright/`. Override `CULLING_SMOKE_URL` for another local server.
Set `CULLING_SMOKE_BROWSER` to an installed Chromium executable to use it instead
of the Playwright browser. For example in PowerShell:

```powershell
$env:CULLING_SMOKE_BROWSER = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/culling-local-smoke.mjs
```

The script blocks external requests and checks that culling makes none after
entering the culling screen. It does not prove that application startup or every
editor feature is offline. Synthetic tests do not calibrate photographic quality.
The culling check also compares pervasive native softness with an otherwise
identical frame containing a small sharp patch between the fixed sampling locations.

For a read-only comparison of a local sports shoot with one photographer's exports:

```powershell
node scripts/culling-selection-audit.mjs 'D:\Photos\Match\RAW' 'D:\Photos\Match\JPEG' match-check
```

This script uses the `sport` profile and matches source/export basenames,
including `edited_` and `autopilot_` prefixes. RAWs use the application's embedded
JPEG preview path. Optional source filenames after the label restrict a diagnostic
run to those originals and also save their analysis sources in ignored output.
Subset runs do not reproduce full-set grouping. Unmatched exports are reported.
Exported frames are examples of one person's choice; unexported frames are not
bad-photo labels. Keep all private files and reports out of commits. Original
hashes, blocked requests and page errors are checked before a successful report.

The inspection script checks one-click opening of full originals, exact imported
bytes, fitting the entire image without clipping, physical pixel scaling, drag
and wheel zoom, four-frame comparison and manual decisions across reruns.
Its worker checks also cover exact decoded crop pixels, measurement caching
and forced remeasurement. For native mode use
`DESKTOP_SMOKE_CDP` with a separate QA profile as described in the Windows guide.

For adjustment-preview checks, run the dev server on port 3101 and execute
`node scripts/editor-preview-smoke.mjs`. Override `EDITOR_SMOKE_URL` for another
local URL. The script checks worker/export pixel parity, alpha preservation,
source caching, latest-request handling, fallback rendering and photo switching.
It also records timings on a generated 24 MP image in `output/playwright/`.
Optional `EDITOR_BASELINE_MODULE` points to a Vite-served copy of an earlier
renderer from this repository for before/after pixel and timing comparisons.
These checks exercise Chromium; they do not verify the installed Tauri application.

`node scripts/raw-redevelop-smoke.mjs [photo.CR2]` starts its own server and checks
that retouching survives a new RAW development. The RAW is only read.

Run `node scripts/editor-history-smoke.mjs` against the same local server to test
Undo/Redo gestures, auto adjustment, crop, restoring originals, project isolation,
save failure/retry and complete browser shutdown/restart. It uses synthetic photos
and an isolated Chromium profile under ignored `output/playwright/history-profile-*`.
It checks original hashes, asset deduplication, atomic rollback and preservation
of legacy metadata. It never opens a normal browser profile or existing user photos.

For clearing the working photo set, start Vite on port 3106 with
`node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 3106 --strictPort`.
In another terminal, run `node scripts/workspace-clear-smoke.mjs`.
`EDITOR_SMOKE_URL` can select a different local server. The check creates a new
profile and synthetic images, then exercises cancelled confirmation, an import
finishing after a clear, rollback after aborted cleanup, Retry, preservation of
saved projects and their past/future image assets, a complete browser restart,
an empty workspace containing only Redo, and unchanged disk originals.
Stop the test server after the checks finish.

For installed WebView2, set `DESKTOP_SMOKE_CDP`, `DESKTOP_SMOKE_PID` and
`DESKTOP_SMOKE_ISOLATED=1` only after launching Studio with a fresh separate
`WEBVIEW2_USER_DATA_FOLDER` and verifying that the WebView process uses it.
See [the Windows guide](docs/desktop.md). The marker alone does not create isolation.
The script refuses a profile with existing projects or workspace photos; never
attach it to a normal working profile. A native reload is checked by the script;
a complete native process restart must be checked separately with the same
isolated profile. Reports go to ignored output.

## License

Contributions are submitted under the repository's MIT license. Retain third-party
license notices and document the source and license of any added asset.
