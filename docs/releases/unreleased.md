# Unreleased

Current Windows preview · [FrameMind Studio 0.2.3](0.2.3.md)

## Po verzi 0.2.3 (nevydáno)

**Nové vyvolání RAW zachová práci.** Každý tah retuše si ukládá masku, nástroj
a nastavení. Po změně expozice nebo vyvážení bílé se tahy přepočítají na nový
základ ve stejném pořadí a se stejným krytím, pixelový ořez se posune s obrazem.
Celá změna je jeden krok historie, přepočet jde zastavit.

JPEG z fotoaparátu a vyvolaný RAW mají jiný výřez. Studio proto jejich polohu
ověřuje z obrazu. Na 11 snímcích CR2 ze dvou velikostí snímače (5616 × 3744
a 6000 × 4000) vyšel u 10 posun 10 × 4 px, respektive 12 × 10 px, vždy shodně
pro danou velikost. Zatmění Měsíce na černé obloze ověřit nešlo. V takovém
případě se Studio zeptá, zda vyvolat bez retuše; odmítnutí nic nezmění.
Jiné značky fotoaparátů ověřené nejsou. Vrstvy z verze 0.2.3 a starších nemají
uložený postup: při shodném výřezu zůstanou v původních barvách, jinak se
Studio zeptá.

**HSL.** Ztmavení sytých barev už nespadne do černé. RGB (0, 0, 200) při
světlosti −50 dává (0, 0, 170), dříve (0, 0, 0). Fotky s touto úpravou se
po otevření vykreslí správně, tedy jinak než dřív.

**Průhledné PNG** zůstane při importu bezztrátové a průhledné. Export do JPEG
podkládá průhledná místa bílou. Neprůhledné obrázky se importují jako dosud.

**Vyřazování neostrých fotek.** Rozhoduje jen rozmazání nejostřejšího místa v záběru.
Na 26 zakázkách (5 515 fotek, 767 vydaných) klesl v režimu Auto počet vyřazených vydaných
fotek ze 164 na 6. Celkem se vyřadí 79 místo 1 222 fotek. Nový **Limit chybných
vyřazení** se naučí z vlastních starších zakázek. Postup a čísla:
[Limit chybných vyřazení](../culling.md#limit-chybných-vyřazení).

**Ostření za objektem** nově vyřazuje, když ani jinde není snímek plně ostrý.
Na stejném archivu to v režimu Auto přidalo 87 vyřazených fotek, z toho 2 vydané;
celkem 166, z toho 8 vydaných.

**Neostrý hlavní objekt.** Studio najde hlavní objekt podle barvy a porovná ostrost jeho obrysů
s okolím. Rozmazaného hráče před ostrou tribunou navrhne vyřadit. Na náhodných 2 058 fotkách
archivu (Vyvážený, výstup 100 %) stoupl počet vyřazených ze 66 na 164, vydaných mezi nimi ze 4
na 6 z 286. Bez modelu a bez rozpoznávání osob. Dříve vyhodnocené sady je potřeba změřit znovu.
[Podrobnosti](../culling.md).

**Ze série nechat jeden snímek** je nová volba, ve výchozím stavu vypnutá. Série
se poznají i při pohybu do půl vteřiny. Na archivu by vyřadila o 789 fotek víc, ale
u 79 vydaných by zůstal jiný snímek téže série. [Podrobnosti](../culling.md#jeden-snímek-ze-série).

**Přidání objektu.** Nový nástroj **Přidat** v retuši vezme objekt z téže nebo jiné fotky v sadě.
Kolem objektu stačí nakreslit rámeček, obrys najde vlastní výpočet podle barvy, hran a ostrosti.
Bez modelu a bez internetu. Chybějící část se doplní tahem, přebytečná ubere tahem s Alt.
Objekt se na místě posouvá, zvětšuje a otáčí. Studio srovná světlo, barvu, ostrost a zrno
s okolím a přenese stín, pokud ho na jednolité zemi najde. Výsledek je samostatná vrstva
a přežije nové vyvolání RAW. Před davem nebo na pozadí stejné barvy obrys obvykle potřebuje
pár oprav tahem. Věc, která na žádné fotce není, Studio vytvořit neumí.
Zkoušeno na 14 objektech z 6 sportovních fotek, jiné žánry zkoušené nejsou.

**Rozložení editoru.** Fotka má víc místa: postup práce je v úzké liště vlevo a nástroje retuše
u hrany plátna mají ikonu i název. Všechny úpravy jsou v jednom panelu s hledáním podle názvu,
složené oddíly si pamatují stav. **Ukázat upravená místa** označí, kam retuš sáhla a jak velkou
část fotky změnila. Výběr lasem má nastavitelnou měkkost okraje.

Kontroly: `node scripts/culling-safeguard-smoke.mjs`, `node scripts/editor-pixel-audit.mjs`,
`node scripts/insert-object-smoke.mjs` a `node scripts/raw-redevelop-smoke.mjs [soubor.CR2]`.

## Automatický výběr po importu ve verzi 0.2.3

Po importu více fotek se spustí místní analýza. Jediná fotka v nové sadě se
otevře v editoru. Zastavený výběr lze znovu otevřít bez automatického spuštění.
Ruční verdikty fotografa mají dál přednost.

Na jedné sadě 12 sportovních JPEG (5616 × 3744) klesl medián měření,
hodnocení a seskupení z 9,25 na 7,34 s. Čtyři běhy na verzi v Chromium,
dva workery, bez použití uložených měření. Časy ve vteřinách v pořadí běhů
byly 18,436 / 9,675 / 8,337 / 8,832 u 0.2.2 a 18,990 / 8,740 / 5,934 / 5,830
po úpravě. Výsledky včetně skupin se shodovaly. Jde o čas výpočtu na jednom
PC, bez načítání sady do rozhraní a exportu.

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
