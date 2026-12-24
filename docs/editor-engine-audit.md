# Editor FrameMind Studia od importu po export

Technický audit z 19. 12. 2026 pro [verzi 0.2.3](releases/0.2.3.md),
revize `b563783`. [Návrh nového jádra](editor-engine-design.md) popisuje
budoucí změny. Tento audit nemění způsob zpracování fotografií.

**První priorita je zachovat práci fotografa při novém vyvolání RAW.**
Studio uchovává originál, ale aktivní úprava závisí na konkrétní rastrové
kopii. Nové vyvolání po potvrzení odstraní z aktivního stavu retuš a pixelový
ořez. Návrat přes historii vrátí i staré vyvolání. Fotograf tak nemůže
jednoduše spojit původní retuš s novým vyvážením bílé.

> **Stav po auditu, 24. 12. 2026.** Ve zdrojovém kódu po verzi 0.2.3 je opravené
> nové vyvolání RAW, průhlednost PNG při importu a výpočet HSL mimo rozsah.
> Text níže popisuje verzi 0.2.3. Přesnost 16 bitů a rozdíl prostorových filtrů
> mezi zmenšeným náhledem a plným exportem zůstávají otevřené.

## Co se dnes skutečně exportuje

| Fáze | Chování ve zdrojovém kódu | Důsledek pro fotografa |
|---|---|---|
| [Import](../App.tsx#L183-L209) a [normalizace](../utils/imageProcessor.ts#L38-L101) | `originalFile` uchovává originál, `baseFile` zobrazitelný základ a `file` aktuální pracovní soubor. JPEG prochází přímo. Ostatní běžné obrázky při úspěšné normalizaci projdou přes canvas do JPEG s kvalitou 0,98 a delší stranou nejvýše 6 000 px. | U průhledného PNG se ztratí alfa už v pracovní kopii. Volba PNG při exportu ji neobnoví. |
| [Import RAW](../utils/rawProcessor.ts#L138-L223) | Výběr největšího dekódovatelného kandidáta a jeho překódování do JPEG. [Vazba na původní RAW](../utils/rawProvenance.ts) přežije předání náhledu do aplikace. | Bez výslovného vyvolání vychází běžný export z pracovní kopie náhledu. Rozlišení může být menší než rozlišení snímače. Culling má vlastní účel a může tento rychlý vstup dál používat. |
| [Vyvolání RAW](../services/rawDevelop.ts#L4-L34) | LibRaw dostane recept EV, vyvážení bílé a obnovy světel. Studio vyžaduje tříkanálový 16bitový výstup do 80 milionů pixelů. Hodnoty dělí 257 a zapisuje do 8bitového ImageData po 128 řádcích. Výsledkem je PNG. | Například vstupy 32 896 a 32 897 skončí oba na hodnotě 128. Jemný rozdíl už pozdější křivka nezvýrazní. Jde o výpočet podle kódu. |
| [Nové vyvolání](../components/EditorView.tsx#L687-L695) | Přepíše pracovní soubor a recept, vyčistí `retouchStack` i `cropRect`. Poměr stran a ostatní parametry ponechá. Potvrzení závisí na rozdílu souborů, samotný pixelový ořez ho nevyvolá. | Ořez zadaný v pixelech se chová jinak než poměr stran. Jde o stav podporovaný rendererem, dostupnost ručního zadání obdélníku v UI audit nepotvrdil. |
| [Retuš](../components/EditorView.tsx#L306-L362) a [vrstvy](../services/retouchStack.ts#L4-L22) | Ukládá se celé plátno jako PNG a zvlášť záplata PNG s polohou a krytím. Změna vrstev znovu skládá jejich základ. | Záplata obsahuje už vypočtené barvy. Pouhé přenesení na nový základ může zanechat barevný šev nebo posun motivu. |
| [Historie](../utils/editorHistory.ts) a [IndexedDB](../services/indexedDbProjectStorage.ts#L92-L149) | Parametry mají historii až 60 kroků zpět. Úložiště odkazuje na původní, základní a aktuální soubor pomocí klíčů. Vrstvy a jejich základ zůstávají uvnitř metadat. | Editor už umí zachovat jednotlivá gesta. Náklady ukládání mnoha retuší je třeba změřit, počet skutečných kopií na disku ze zdrojového kódu určit nelze. |

## Kde se mění obraz

[Sdílený renderer](../utils/imageRenderer.ts#L47-L251) nejprve ořízne a změní
velikost. Následují jas, kontrast, stíny, světla, sytost a živost.
Výsledky zapisuje do osmibitového pole ještě před [temnou komorou](../utils/darkroom.ts#L7-L44).
Jas násobí hodnoty kanálů bez explicitního převodu do lineárního světla.
V této cestě chybí explicitní převod podle vstupního a výstupního ICC profilu.
Chování barevné správy konkrétního monitoru audit neměřil.

Odšumění aplikuje plošný filtr `blur`. Ostrost a zřetelnost používají týž
čtyřsousední Laplaceův operátor s prahem 10 a různou vahou. Vodoznak se
kreslí nakonec. Zebra se zapíná pro náhled před prostorovými filtry,
takže nemusí ukázat přepaly vzniklé až doostřením.

[Worker náhledu](../workers/editorPreview.worker.ts) drží jednu dekódovanou
bitmapu, [fronta](../utils/editorPreview.ts) slučuje požadavky a při chybě
přechází na hlavní vlákno. Delší strana je omezena na 1 600 px.
[Export](../utils/imageProcessor.ts#L184-L210) běží přes DOM canvas na hlavním
vlákně. [Dávka](../components/EditorView.tsx#L645-L675) kontroluje přerušení
mezi výstupy. Dlouhou synchronní smyčku jednoho snímku tak nepřeruší.
[Profil s poměrem stran](../utils/delivery.ts#L12-L16) navíc pro daný výstup
nahrazuje pixelový ořez středovým ořezem. Uložený ořez snímku přitom nemění.

## Reprodukovatelná měření

V kořeni repozitáře s nainstalovanými závislostmi a Chromiem spusť
`node scripts/editor-pixel-audit.mjs`. Cestu k vlastnímu Chromiu lze zadat
přes `STUDIO_CAPTURE_BROWSER`. [Skript](../scripts/editor-pixel-audit.mjs)
spouští Vite na loopbacku, používá prázdnou stránku a skutečné moduly
editoru. Generuje pouze syntetické vstupy v paměti.

Chromium 149.0.7827.55, aktivní worker, pruhy široké 2 px v šedých tónech
68 a 188 na obrazu 3 200 × 128 px. Referencí je náhled 1 600 × 64 px.
Tabulka uvádí absolutní rozdíl kanálů RGB na škále 0–255. PNG se po
exportu znovu dekóduje. Druhá cesta zmenšuje plný výstup na polovinu
pomocí canvasu s vysokou kvalitou interpolace.

| Nastavení | PNG 50 % · maximum | Plné PNG po zmenšení · průměr | Plné PNG po zmenšení · maximum |
|---|---:|---:|---:|
| Bez úprav | 0 | 0 | 0 |
| Jas +12, středy +10 | 0 | 0 | 0 |
| Ostrost +25 | 0 | 29,51 | 30 |
| Odšumění 60 | 0 | 3,87 | 9 |

Při stejné velikosti se všechny čtyři dvojice shodly. Filtr aplikovaný
na zmenšený obraz pracuje s jinými sousedními pixely než filtr na původním
rozlišení. Pruhy tento rozdíl záměrně zvýrazňují. Čísla neurčují průměrnou
odchylku na fotografiích.

Další dvě sondy zachytily konkrétní ztráty.

- Průhledné PNG 1 × 1 px s alfou 0 prošlo normalizací jako JPEG s alfou 255.
- [HSL](../utils/darkroom.ts#L14-L36) pro RGB (32, 0, 0), červené pásmo
  a světlost −50 vrátilo černou. Po posunu vychází (2, −30, −30).
  Záporný jas dá index křivky −1, čtení mimo pole vyrobí `NaN` a zápis
  do `Uint8ClampedArray` jej skryje nulou. Oprava musí vymezit doménu
  křivky a samostatně otestovat mezní hodnoty. Shoda náhledu a exportu
  společnou chybu výpočtu neodhalí.

Skript vyžaduje aktivní worker a přesnou shodu při shodném rozlišení.
Ostatní údaje vypisuje pro porovnání budoucích verzí. Chybné chování
není požadovaným výsledkem testu.

Kontrola typů a 226 stávajících testů prošly. Audit neověřoval skutečný
RAW z fotoaparátu, nativní dialogy Windows, barevně kalibrovaný monitor,
špičku RAM ani výkon GPU.
