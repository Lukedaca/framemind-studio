# FrameMind Studio documentation

[FrameMind Studio 0.3.0 for Windows x64](https://github.com/Lukedaca/framemind-studio/releases/tag/v0.3.0) is the current unsigned development preview (303 MB).
[Release notes and SHA-256](releases/0.3.0.md) · [Interface screenshots](../demo-screenshots/README.md)

Import photos from Overview and review uncertain frames and suggested rejects.

Director groups related photos for review. The editor adds local RAW development,
darkroom adjustments, retouch layers, objects added from other photos and batch delivery profiles. Technical culling
uses `local-2.0` and embedded RAW previews. Check rejected frames manually.

Release 0.1.8 added batch-adaptive culling strictness (`Auto` / Conservative / Balanced / Strict),
directional motion-blur and back-focus rejection, optical series ranking, photo-by-photo queue filters,
EXIF micro-strip, subject-centered 1:1 inspection, Contact Sheet light-table grid, batch adjustment sync,
and darkroom UI polish. See [release 0.1.8](releases/0.1.8.md) and [previous release 0.1.7](releases/0.1.7.md).


- [Český přehled funkcí, dat a omezení](../README.md)
- [English feature, data and limitation guide](../README.en.md)
- [Windows installation, updates and native verification](desktop.md)
- [Editor audit and reproducible pixel measurements for 0.2.3 (Czech)](editor-engine-audit.md)
- [Proposed non-destructive image processing pipeline (Czech)](editor-engine-design.md)
- [Local culling: measurement, automatic selection, comparison and shortcuts (Czech)](culling.md)
- [Release 0.3.0 · Personal styles, masks, motion preferences, RGB16 PNG and XMP (Czech)](releases/0.3.0.md)
- [Release 0.2.8 · RAW brightness, portrait RAW, smooth contrast, faster import (Czech)](releases/0.2.8.md)
- [Release 0.2.7: repeats without a capture time, pairs side by side, safer files (Czech)](releases/0.2.7.md)
- [Release 0.2.6: rejecting repeated shots of one moment (Czech)](releases/0.2.6.md)
- [Release 0.2.4: adding objects, new editor layout, fewer wrong rejections (Czech)](releases/0.2.4.md)
- [Release 0.2.0 – Director, RAW development and retouch layers](releases/0.2.0.md)
- [Release 0.1.9: fully local, no models, automatic selection](releases/0.1.9.md)
- [Release 0.1.8: adaptive strictness, optical defect rejection and darkroom UX](releases/0.1.8.md)
- [Release 0.1.7: local automatic analysis and photo-by-photo review](releases/0.1.7.md)
- [Release 0.1.6: clear the working photo set](releases/0.1.6.md)
- [Release 0.1.5: model reuse and brush response](releases/0.1.5.md)
- [Release 0.1.4: retouching, subject regions and verified duplicates](releases/0.1.4.md)
- [Unreleased status and archived implementation history](releases/unreleased.md)
- [Current interface screenshots](../demo-screenshots/README.md)
- [Previous release 0.1.3](releases/0.1.3.md)
- [Previous release 0.1.2](releases/0.1.2.md)
- [Contributing and optional synthetic browser checks](../CONTRIBUTING.md)

The source of truth is this repository, `Lukedaca/framemind-studio`.
The product page is [framemind.cz/photo](https://framemind.cz/photo/); use the
source guide and release notes above to distinguish current code from published
downloads. GitHub hosts code and downloads, not private projects or photos.

`culling-local-audit.md` is a dated implementation and verification log.
Documents under `plans/` are historical proposals, not current feature contracts.
Use the current guides above when a historical plan differs from the application.
