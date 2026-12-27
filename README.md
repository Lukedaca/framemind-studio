**[Česky](README.md) · [English](README.en.md) · [MIT](LICENSE)**

<div align="center">
  <img src="public/brand/readme-logo-cs.png" alt="FrameMind" width="440" />
  <h1>FrameMind Studio</h1>
  <p>Lokální desktopové fotostudio pro Windows: import, výběr, úpravy, retuš a export</p>
</div>

FrameMind Studio je open-source aplikace pro lokální provoz na vlastním počítači.
[Stáhnout FrameMind Studio 0.3.0 pro Windows x64](https://github.com/Lukedaca/framemind-studio/releases/tag/v0.3.0) · [Změny a SHA-256](docs/releases/0.3.0.md)

Director seskupí související záběry. Klávesou K fotku ponecháte, R ji vrátíte ke kontrole
a X vyřadíte. **Upravit vybrané** otevře jen vaše ruční volby K. Import a culling používají
u RAW vložený JPEG. V editoru můžete podporovaný originál vyvolat přes LibRaw do 8bitové
pracovní kopie sRGB s jasem podle náhledu z foťáku. Původní soubor zůstane beze změny.

Přehled využívá celou šířku pro import nebo aktuální sadu. Fotky sem můžete přetáhnout. Jedna se otevře v editoru, sada ve Výběru.
Po analýze otevřete **Prověřit návrhy**. Nejdřív projdete nejisté záběry, potom návrhy
na vyřazení. Ruční volby zůstanou zachované.

Retuš umí věci odstranit i přidat. Nástrojem **Přidat** vezmete objekt z téže nebo jiné fotky,
stačí kolem něj nakreslit rámeček.

**Vlastní styl pro každou zakázku**

V editoru uložte vybrané posuvníky pod vlastním názvem a přeneste je třeba jen na ruční výběr K. Každé fotce zůstane vlastní ořez, retuš i masky. Štětcem, kruhem nebo přechodem upravíte expozici, sytost, teplotu a ostrost. Jasový a barevný šum můžete tlumit zvlášť.

Po vyvolání RAW lze aktuální fotku znovu zpracovat přímo z originálu a uložit do 16bitového PNG. Náhled zůstává 8bitový. Pro 16 bitů vypněte vodoznak, retuš a starší redukci šumu rozostřením. Popis, autora, práva, město, klíčová slova a hodnocení můžete uložit do samostatného XMP.

![Director ve FrameMind Studiu 0.3.0](demo-screenshots/studio-v030-20261227-director.webp)
Autorem a správcem je [Lukáš Drštička (Lukedaca)](https://github.com/Lukedaca).

**Vše běží v počítači:** Studio nepoužívá modely strojového učení, cloudové služby
ani API klíče. Culling, automatický výběr, retuš i laso počítají vlastní algoritmy
z pixelů fotografie; písma jsou přibalená. Aplikace se nepřipojuje k internetu,
bezpečnostní politika (CSP) povoluje jen vlastní soubory aplikace.
Platí od vydání 0.1.9; starší instalátory ještě obsahovaly modely a dvě cloudové funkce editoru.
Podrobnosti: [Připojení a data](#připojení-a-data).

## Instalace do Windows

Desktopová verze používá **Tauri 2, Rust a Microsoft WebView2**. Rozhraní v Reactu
je zabalené v samostatném okně aplikace. Instalovaná aplikace nepotřebuje spouštět
Vite, terminál ani externí prohlížeč.

**Klientské vydání zatím není dostupné.** Balíček 0.3.0 v
[GitHub Releases](https://github.com/Lukedaca/framemind-studio/releases/tag/v0.3.0) je nepodepsaný
vývojový náhled. Nedoporučujeme jej distribuovat klientům. Windows může zobrazit
SmartScreen nebo instalaci zablokovat; vypínání ochrany není součástí instalačního postupu.

Uživatel nepotřebuje Git, Node.js ani Rust. Instalátor obsahuje offline instalační
program WebView2 pro počítače, kde runtime chybí; proto má přibližně 303 MB.
Instalace je pro současného uživatele; aplikace má zástupce a standardní odinstalaci.
Pro přípravu klientského vydání je nutný důvěryhodný podpis vydavatele.
Podpis ověřuje původ a integritu souboru; sám negarantuje okamžité odstranění
varování SmartScreen. [Oficiální vysvětlení Microsoftu](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation).
Vydání pro macOS a Linux nebyla sestavena ani ověřena.

Podrobnosti o sestavení, datech a ověření: [docs/desktop.md](docs/desktop.md).
[Novinky ve verzi 0.3.0](docs/releases/0.3.0.md) · [Předchozí verze 0.2.8](docs/releases/0.2.8.md)
Navazuje na [0.1.7](docs/releases/0.1.7.md) (lokální automatika a výběr fotku po fotce), adaptivní retuš, klonovací a hojivý štětec, celé originály a označení hlavního motivu.
Přehled dokumentace: [docs/README.md](docs/README.md).

[Patnáct snímků rozhraní](demo-screenshots/README.md) ukazuje verzi 0.3.0 v Chromiu na veřejných ukázkových fotkách.

## Vývoj a spuštění ze zdrojů

Potřebujete Git, Node.js 22 a npm. Node 22 používá také CI.

```bash
git clone https://github.com/Lukedaca/framemind-studio.git
cd framemind-studio
npm ci
npm run dev
```

Otevřete adresu vypsanou Vite, obvykle **http://127.0.0.1:3000**.
Vývojový server naslouchá pouze na `127.0.0.1`.

```bash
npm run typecheck
npm run test:run
npm run build:desktop
```

Studio je pouze desktopová aplikace; webový build ani PWA neexistují.
`npm run dev` slouží jen k vývoji rozhraní v prohlížeči.
GitHub Actions provádí kontrolu typů, testy a desktopový frontend build.
Samostatný Windows workflow sestavuje artefakt označený `UNSIGNED-DEVELOPMENT-ONLY`.
Ověřuje také odmítnutí nepodepsaného instalátoru kontrolou klientského vydání. Nic nenasazuje.

Pro culling musí prohlížeč podporovat Web Workers, `createImageBitmap` ve workeru
a `OffscreenCanvas`. Bez nich analýza ohlásí chybu; těžký výpočet se nepřesouvá
na hlavní vlákno.

Pro sestavení desktopové verze jsou navíc potřeba Rust stable, MSVC C++ nástroje,
Windows SDK a WebView2. Postup popisuje [desktopová dokumentace](docs/desktop.md).

```bash
npm run desktop:dev
npm run desktop:build
```

Instalátor vzniká v `src-tauri/target/release/bundle/nsis/`.
`npm run build:desktop` sestaví pouze frontend do `dist-desktop/`, nikoli instalátor.

## Co aplikace obsahuje

| Oblast | Současné chování |
|---|---|
| Import | JPEG, PNG, WebP; podporované RAW přípony se zpracují přes vložený JPEG náhled |
| Výběr | Director, fotka po fotce, kontaktní arch, detail 1:1, porovnání až čtyř záběrů a K / R / X |
| Úpravy | Jeden panel s hledáním, vyvolání RAW, histogram, RGB křivky, HSL, lokální světlo, zebra, sjednocení podle referenční fotky a náhled ve druhém okně |
| Retuš | Klonování, hojivý štětec, chytré laso, přidání objektu z jiné fotky a jednotlivé vrstvy s možností změnit krytí nebo zásah odebrat |
| Export | JPEG či PNG, další JPEG varianty, vodoznak a kontaktní arch. Dávka ve Windows zachová existující soubory a ověří zápis |
| Projekty a klienti | Lokální CRM a místní náhled vybraných fotek projektu v profilu aplikace; nic se nezveřejňuje |
| Rozhraní | Čeština a angličtina; Windows desktop |

Pracovní náhled úprav je bezeztrátový PNG s delší stranou nejvýše 1600 px.
Výpočet běží ve workeru a opakované posuny používají již dekódovanou fotku;
mezilehlé požadavky se zahazují. Bez podpory workeru je dostupný omezený náhled
na hlavním vlákně. Náhled i export používají stejný vykreslovací postup,
export ale zachovává zvolené rozlišení původní fotky. Pracovní náhled není
kontrola detailu originálu v měřítku 1:1.

Úpravy, automatika, ořez, retuš a obnovení originálu sdílejí historii Zpět/Znovu.
Jeden tah posuvníku tvoří jeden krok; historie drží nejvýše 60 kroků v každém
směru. Rozpracovaná sada i projekty se ukládají lokálně včetně snímků a historie
a obnoví se po nové relaci. Stav „Uloženo lokálně“ potvrzuje dokončený zápis;
při chybě lze uložení opakovat. Importované originály na disku se nepřepisují.

Desktop používá systémové dialogy pro uložení jedné fotky i výběr složky pro sadu.
Ve webovém vývojovém režimu ukládání používá File System Access API, pokud jej
prohlížeč nabízí; jinak se jednotlivé soubory stahují přes prohlížeč.

## Nová práce a vyprázdnění sady

Studio po spuštění obnoví poslední pracovní sadu včetně historie (pokud nebyl dokončen výběr, vrátí se přímo do cullingu).
Při importu do rozpracované sady lze zvolit **Přidat k aktuální sadě** nebo **Začít novou sadu (nahradit)**; z přehledu karta **Nová sada** rovnou předvybere nahrazení.
Pro úplné vyčištění klikněte vlevo pod postupem na **Vyprázdnit sadu** a potvrďte dialog. Aplikace přejde na prázdný import a zruší
historii Zpět/Znovu této pracovní sady. Výsledky mimo uložený projekt si předem exportujte.

Uložené projekty, klienti a originály na disku zůstanou zachované. Otevřený projekt
se od pracovní sady odpojí; jeho fotografie lze znovu otevřít přes Projekty.
Vyprázdnění odstraní jen místní obrazové kopie, které nepotřebuje žádný uložený
projekt ani jeho historie. Zrušení potvrzení nic nemění.

Před zavřením počkejte na **Uloženo lokálně**. Při chybě použijte **Zkusit znovu**;
dokud zápis neprojde, může se po restartu vrátit poslední úspěšně uložený stav.

## Lokální automatický culling

Analýza běží v samostatných workerech, nejvýše ve dvou souběžných větvích. Měří náhled s delší stranou
nejvýše 768 px: rozložení jasu, přepaly, stíny, kontrast, indikátory detailu,
šumu a směrového rozmazání. EXIF se podle dostupnosti čte z původního souboru.
Profil vyberete ručně; mění váhy technického skóre, nikoli obsahovou analýzu.

U větších zdrojů se měří až devět pevných výřezů 384 × 384 px bez zmenšení.
Nejvýše čtyři další výřezy podle struktury náhledu pokryjí i místa mimo původní
mřížku. Bez ručních či automatických oblastí vychází skóre a reference série z pevných míst;
doplňkový ostrý detail může zabránit vyřazení a poslat snímek ke kontrole.
Výřezy se měří postupně. Samotná mřížka neurčuje subjekt a důležitý detail lze minout.

Engine **local-2.0** pracuje bez modelu a stejným postupem pro JPEG, export
z telefonu i vložený náhled RAW libovolné značky; značková metadata ostření nečte.
Rozmazání hran měří v pixelech na mřížce výřezů 128 × 128 px přes celý záběr
(12 podél delší strany) pro zvolený výstup (100 % / tisk A4 / web).
Z obrysů předmětů pozná, když ostření skončilo za hlavním objektem: obrys nese
neostrost předmětu v popředí. Takový snímek jde ke kontrole; když ani jinde není plně ostrý,
navrhne ho Studio vyřadit. Stejně posoudí hlavní objekt, který je výrazně měkčí než jeho okolí. Přidává automatickou přísnost (**Auto / Opatrný / Vyvážený / Přísný**),
vyhodnocení směrového pohybového rozmazání, silného back-focusu i optické porovnání sérií,
filtr fronty a EXIF proužek ve výběru fotku po fotce, 1:1 lupu na motiv (`Z`), mapu ostrosti (`M`),
porovnání série (`C`) a čistý kontaktní arch celé sady.
[Optická ostrost a ověření](docs/culling.md#změny-local-20--14-listopadu-2026-optická-ostrost). Ruční označení
není potřeba. Automatika nerozpoznává oči ani rozhodující moment a může minout důležitý
detail. Vydání 0.1.8 místo toho hledalo objekty přibaleným modelem U²-NetP; ten je odstraněný. Předchozí instalátor 0.1.7 zavedl základ **local-2.0**.
[Změny 0.1.8](docs/releases/0.1.8.md) a [0.1.7](docs/releases/0.1.7.md) zahrnují také čtyři ruční oblasti,
jejich ověřené porovnání a fotografický záměr po snímcích. **Použít výběr a otevřít
editor** po potvrzení odebere vyřazené z pracovní sady a pokračuje do úprav;
**Zpět** obnoví snímky, skóre, verdikty i vysvětlení. Originály na disku se nemažou.
Po měření se otevře **Fotka po fotce**. K/R/X uloží volbu a posune dál;
opakovaná stejná volba ji neruší. Šipky procházejí všechny snímky a fronta dovoluje
přejít přímo na fotografii. Poslední rozhodnutí otevře shrnutí; **Projít znovu**
zachová dosavadní volby. **Detail 1:1** otevírá originál na 100 %.
**Odevzdám jako** v hlavičce přepočítá návrhy pro 100 %, tisk A4 nebo web bez nového měření.
Přepínač **Celá sada** zpřístupní mřížku, profil, záměr a porovnání.
Kliknutí na fotografii v mřížce otevře
celý původní obrazový soubor bez dalšího převodu nebo komprese. Tlačítkem `+`
lze vybrat až čtyři snímky k porovnání. Výchozí pohled ukáže celý záběr;
100 %, 200 % a 400 % umožňují kontrolu detailu, kolečko mění zoom a tažení posouvá
fotografii. Měřítko 100 % zohledňuje hustotu displeje. K/R/X mění ruční volbu
aktivního snímku, 0 ukáže celý záběr, 1 nastaví 100 % a Esc náhled zavře.
Při výběru se u RAW zobrazuje vložený JPEG. Originál lze vyvolat v editoru.

V porovnání lze ručně **Označit hlavní motiv** a kliknutím určit oblast
128 / 256 / 384 px. Lze přidat až čtyři oblasti a polohy
přenést na porovnávané snímky. Jejich ostrost v původním rozlišení vstupuje do skóre;
nejistý detail vyžaduje kontrolu. Důraz na označené detaily může navrhnout vyřazení
při silných známkách rozmazání. Záměrný pohyb, autorská volnost a sada pro skládání
mají samostatná pravidla popsaná v návodu. Automatika odhaduje hlavní objekt z ostrosti
a obrysů, nikoli skutečný fotografický záměr nebo správnost hlavního motivu.
Nadbytečná kopie vyžaduje shodu všech dekódovaných pixelů JPEG/PNG nebo SHA-256
původních RAW dat; podobný náhled nestačí. Rozpor měření detailu ve dvou měřítkách
přidá důvod ke kontrole, sám nezpůsobí vyřazení.

Postup výběru a klávesové zkratky: [návod k lokálnímu cullingu](docs/culling.md).

Opakovaný běh používá hotová měření uložená u fotek, i po restartu Studia;
po zastavení tedy není potřeba znovu dekódovat dokončené snímky.
`Přeměřit vše` je obejde. Znovu importovaný soubor se měří znovu;
shodný název, velikost ani čas souboru se nepovažují za důkaz totožnosti.
Při relativním porovnání série se výřezy 1:1 používají jen při dostatečné opoře
a stejných rozměrech zdrojů. Zmenšení nesmí zakrýt výrazně měkké originální
detaily: vyřazení pak navíc vyžaduje slabý detail samotného kandidáta, nízký šum
a ostrou referenci. Ostrý výřez kandidáta takový návrh blokuje.
Seskupování používá již provedená porovnání
místo opakovaného výpočtu stejných dvojic.

- Skóre 0–100 má rozpis jednotlivých příspěvků. Není to pravděpodobnost kvality snímku.
- Podobnost využívá obrazovou strukturu, barvy a hashe. Série navíc používají čas pořízení
  nebo návaznost názvů souborů. Seskupení nemusí najít všechny podobné snímky,
  zejména u velkých sad s omezeným hledáním kandidátů. Malý posun fotoaparátu
  se při porovnání sérií kompenzuje; taková shoda sama neznamená duplicitu.
- Automatika navrhuje **ponechat**, **zkontrolovat** i **vyřadit**. Vyřazovací návrhy
  mají konkrétní důvod: téměř prázdný plošně oříznutý náhled, nadbytečný téměř
  totožný záběr, výrazně slabší detail oproti lepšímu snímku ověřené série
  nebo široce doložené měkké detaily ve výřezech 1:1 bez nalezené ostré oblasti.
- Opakované záběry stejného okamžiku navrhne vyřadit a nechá z nich lepší snímek. Kolik jich
  odejde, plyne z času pořízení a podobnosti obrazu, bez kvóty. Bez času pořízení rozhoduje obraz a číslo souboru.
- Vyřazené opakování je vidět vedle ponechaného snímku; **P** je prohodí.
- **K** = ponechat, **R** = zkontrolovat, **X** = vyřadit.
- Ruční volby zůstávají při opakované analýze i změně profilu.
- Ruční výběr reprezentanta zachovává ruční verdikty ostatních snímků.
- Odebrání vyřazených vyžaduje potvrzení a odstraní je ze sady v aplikaci.
  Originály na disku se nemažou.
- Běh lze zastavit; hotová měření zůstávají k dispozici.

Náhledové metriky neposuzují oči, výraz ani rozhodující moment. Směrový indikátor není důkaz pohybového rozmazání.
Nová automatika prošla celou místní sadou 251 RAWů a kontrolními ostrými a uměle
rozmazanými snímky portrétu, zvířete a produktu. Nejde o reprezentativní ověření
přesnosti napříč žánry a fotoaparáty; podrobnosti jsou v poznámkách k vydání 0.1.7.

Z RAW se měří vložený JPEG, nikoli RAW senzorová data. Jeho zpracování ve fotoaparátu
ovlivňuje měření. Starší automatické výsledky vyžadují novou analýzu;
ruční rozhodnutí mají přednost.

### Limit chybných vyřazení

V režimu **Auto** se Studio umí naučit z vašich starších zakázek, jak přísně smí
vyřazovat neostré fotky, aby na nich nepřekročilo zvolený podíl vydaných fotek
(0,5–3 %). Ukládá jen počty.
[Postup a měření](docs/culling.md#limit-chybných-vyřazení)

### Automatický výběr

Panel **Automatický výběr** v cullingu vybere zadaný počet fotek. Nerozhoduje podle
jedné vlastnosti: kombinuje 25 kritérií z pixelů (oddělení a ostrost objektu, světlo,
barvy, kompozice, plocha pleti, postavy ve scéně). Myšlenky kritérií vycházejí
z odborné literatury o hodnocení fotografií (Ke a kol. 2006, Luo a Tang 2008,
Hasler a Süsstrunk 2003, Kovač a kol. 2003), implementace je vlastní.

Váhy kritérií se učí jen z rozhodnutí daného fotografa, pro každý žánr zvlášť:
ve dvojicích fotek z jedné zakázky porovnává vybranou s nevybranou (párové řazení,
inspirace Yeh a kol. 2010). Učit lze z vlastních voleb K/X, nebo ze starší zakázky
(složka originálů proti složce vydaných fotek, párování podle názvu souboru).
Výběr upřednostní jeden snímek z každého momentu a zbývající místa doplní podle skóre.
Hvězdičky označují návrhy. Vaše volby K/R/X mají přednost. Profil zůstává v počítači.

Ve dvou sportovních sadách (227 záběrů) obsahovalo 78 návrhů 13 z 39 odevzdaných fotek.
Náhodný výběr by v průměru zahrnul 13,6. Technický filtr vyřadil osm odevzdaných snímků.
Před předáním projděte i vyřazené fotky. [Postup a omezení](docs/releases/0.2.0.md)

## Lokální retuš

**Štětcová retuš** dopočítá přetřené místo z pixelů téže fotky: hledá podobné
kousky textury ve více měřítkách a skládá z nich výplň. Neběží žádný model a nic
se nestahuje. Výpočet probíhá ve workeru v původním rozlišení; velmi velké oblasti
se počítají zmenšené a dostanou zrno podle okolí.
**Klonování** kopíruje skutečnou texturu ze vzorku vybraného pomocí Alt + kliknutí.
**Hojivý štětec** přenese jemnou texturu a přizpůsobí její barevnost cílovému místu.
Volbou **Sladit barvu s okolím** lze vypnout konzervativní sjednocení barvy na okraji masky.

**Chytré laso** rozdělí fotku na úseky podle barev a hran. Klik spojí úseky kolem
místa kliknutí a nabídne rozsah **Část / Objekt / Celek**; další klik přidá, Alt + klik ubere.
Laso nerozpoznává objekty, drží se barevných a obrysových hranic.
Okraj výběru lze změkčit.

**Přidat** vezme objekt z téže nebo jiné fotky v sadě. Nakreslíte kolem něj rámeček a obrys
najde výpočet podle barvy, hran a ostrosti. Tahem část přidáte, tahem s Alt uberete.
Objekt posunete, zvětšíte nebo otočíte; Studio srovná světlo, barvu, ostrost a zrno s okolím
a přenese stín, pokud ho na jednolité zemi najde. Před davem nebo na pozadí stejné barvy
obrys obvykle potřebuje pár oprav. Věc, která na žádné fotce není, Studio vytvořit neumí.

**Ukázat upravená místa** označí, kam retuš sáhla a jakou část fotky změnila.

Vzdálené části masky dostanou vlastní výřezy místo společného zmenšení celé oblasti.
Blízké části s překrývajícím se okolím se slučují; počet zpracovávaných oblastí je
omezen na 16. **Okolí retuše** určuje, jak daleko smí výplň hledat materiál:
vyvážené, jemný detail z blízkého okolí, nebo širší okolí.
Volba **Porovnat varianty před použitím** nejprve připraví až tři varianty
stejné masky. Do fotky se vloží až vybraný výsledek jako jeden krok historie;
zrušení ani Escape fotografii nemění. Shodné varianty se zobrazí jen jednou.

Pracovní kopie retuše se ukládá bezeztrátově do PNG, takže opakované tahy
nepřidávají JPEG kompresi. JPEG lze zvolit při konečném exportu.
Pracovní PNG může zabírat více místa než původní JPEG.
Laso ani výplň nezaručují přesný obrys a kvalitu doplnění; velká místa se
složitou scénou mohou vyžadovat další tah nebo klonování.
Výkon závisí na zařízení, prohlížeči a zvolené výpočetní cestě.

## Připojení a data

| Funkce nebo zdroj | Připojení / uložení |
|---|---|
| Culling a automatický výběr | Vlastní algoritmy ve workeru, bez modelu, sítě a klíče |
| Retuš a chytré laso | Vlastní algoritmy ve workeru, bez modelu, sítě a klíče |
| Písmo rozhraní | Přibalené (Inter, Manrope, Geist Mono, licence OFL-1.1), nic se nestahuje |
| Profil automatického výběru | Místní profil aplikace (localStorage); jen váhy kritérií pro každý žánr |
| Projekty, klienti a rozpracovaná sada | IndexedDB v místním profilu; snímky, úpravy a historie, bez synchronizace mezi zařízeními |
| Vývojové závislosti | `npm ci` a první Rust build stahují závislosti; instalovaný uživatel je nepotřebuje |

Bezpečnostní politika desktopové aplikace (`src-tauri/tauri.conf.json`) povoluje
připojení jen k vlastním souborům aplikace a jejímu IPC. API klíč nikde není potřeba;
klíč uložený staršími verzemi se při spuštění smaže.

Místní profil **není nezávislá záloha fotografií**. IndexedDB ukládá kopie snímků
odděleně od nastavení, při posunu posuvníku se znovu nezapisují obrazová data.
Ponechte originály na disku a výsledky exportujte. Smazání dat profilu odstraní
místní projekty i uložené kopie; změna hostu nebo portu používá jiné úložiště.
Starší JSON z `localStorage` zůstává zachovaný a jeho metadata se přečtou.
Obrazová data, která JSON nikdy neobsahoval, je nutné importovat znovu; aplikace
to u takového projektu zobrazí. Náhled galerie není veřejný hosting fotografií.

Desktop má vlastní profil WebView2 pod `%LOCALAPPDATA%\cz.framemind.studio\`.
Data z původního prohlížeče se do něj automaticky nepřenesou. Nový frontend používá
stejné místní IndexedDB úložiště. Obnova pracovního stavu byla ověřena v odděleném
Chromiu. Při místní aktualizaci na 0.1.6 zůstalo všech 346 existujících souborů
IndexedDB a localStorage před otevřením aktualizované aplikace beze změny.
Samostatný test nainstalované aplikace ověřil vyprázdnění, úplný restart a zachování
syntetického uloženého projektu; nejde o kontrolu každého dříve uloženého projektu.
Při odinstalaci je odstranění dat samostatná volba.

## Omezení a ověření

- Vyvolání RAW používá 16bitový mezivýsledek a 8bitovou pracovní kopii sRGB. Opakované vyvolání tahy retuše přepočítá a ořez posune s obrazem; když polohu snímku nejde ověřit, Studio se nejdřív zeptá.
  Soubor bez použitelného vloženého JPEG nemusí jít importovat.
- Studio nemá uživatelské účty, serverové úložiště ani synchronizaci mezi zařízeními.
- Verze 0.3.0 prošla kontrolou typů a 332 testy ve 41 souborech. [Rozsah ověření](docs/releases/0.3.0.md)
- Instalaci na čistých Windows ani přesnost napříč žánry a fotoaparáty jsme neověřili.
- Retuš bez modelu není ověřená na všech typech scén; velké složité oblasti mohou vyžadovat ruční dokončení.

Historický audit a záznam implementace: [docs/culling-local-audit.md](docs/culling-local-audit.md).
Starší soubory v `docs/plans/` jsou návrhy, nikoli potvrzení současných funkcí.

## Příspěvky a licence

Postup pro bug reporty, změny a ověření: [CONTRIBUTING.md](CONTRIBUTING.md).
Správce: [CONTRIBUTORS.md](CONTRIBUTORS.md).
Zdrojový kód je pod [licencí MIT](LICENSE). Závislosti mají vlastní licence;
přibalená písma jsou pod licencí OFL-1.1.
