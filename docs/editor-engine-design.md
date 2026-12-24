# Návrh nedestruktivního obrazového jádra

Návrh z 19. 12. 2026 vychází z [auditu verze 0.2.3](editor-engine-audit.md).
Krok 1 (bezpečné nové vyvolání) je od 24. 12. 2026 ve zdrojovém kódu. Ruční
zarovnání neověřeného snímku a společný prostor souřadnic pro otočené snímky
zatím chybí, Studio se v takovém případě zeptá. Kroky 2 až 4 aplikace neobsahuje.

## Co má fotograf získat

Fotograf vyvolá RAW, odstraní rušivý předmět, ořízne scénu a upraví pleť.
Potom změní vyvážení bílé. Studio znovu vykreslí stejnou kompozici,
zachová úpravy a ukáže případný konflikt přímo v dotčeném místě.
Jediné Zpět vrátí celou předchozí variantu. Totéž musí fungovat po restartu.

## První změna v editoru

Začít oddělením uloženého postupu od vykresleného souboru. Dočasně zachovat
současné vykreslování i formát starých projektů. Pro první ověřitelný krok
stačí přidat do vývojové větve samostatnou funkci pro změnu vyvolání,
která připraví novou revizi před zápisem do historie.

| Situace | Výsledek změny vyvolání |
|---|---|
| Stejný snímek, ověřená shoda obrazové plochy | Zachovat ořez, masky, nastavení i pořadí vrstev. Přepočítat editovatelné tahy. |
| Jiná velikost se známou transformací | Převést hranice ořezu a souřadnice přes společný prostor originálu. Přepočítat poloměry a místa vzorkování. |
| Neznámý výřez JPEG, změna orientace bez mapování nebo chybějící údaje | Zachovat předchozí variantu. Ukázat nový základ vedle původní kompozice a nabídnout ruční zarovnání nebo zrušení. Shodný poměr stran není důkazem shodné scény. |
| Starší PNG záplata | Zachovat její přesné bajty a vazbu na původní základ. Nabídnout kontrolu překrytí, případně novou retuš. Neodvozovat chybějící tahy z pixelů. |
| Zrušení, chyba dekódování, změna snímku nebo revize během výpočtu | Zahodit pouze nově vytvořené dočasné prostředky. Aktivní revize i historie zůstanou beze změny. |

Při potvrzení zařadit jednu změnu do stávajícího `historyReducer`.
Nevyřešenou variantu neodeslat potichu do dávkového exportu. Předem ukázat
dotčené snímky a umožnit použít jejich poslední potvrzené verze.

## Data a životnost

- **Zdroj** má stabilní identifikátor v lokálním úložišti, nezměněný soubor,
  orientaci, aktivní obrazovou plochu a informaci o barevném profilu.
  Vložený JPEG je samostatný náhled. Culling dál používá dosavadní vstup.
- **Revize** nese verzi algoritmu, odkaz na zdroj, recept vyvolání,
  transformaci geometrie, vrstvy, masky a tónové parametry. Každá varianta
  sdílí stejné původní bajty. Předvolba exportu se aplikuje na kopii revize.
- **Vrstva** nově uchová nástroj, cestu štětce nebo masku, zdroj vzorku,
  krytí, parametry výpočtu a verzi algoritmu. Pro náhodné vzorkování uloží
  i počáteční stav generátoru. Původní rastrová záplata zůstává samostatný
  typ vrstvy s identifikátorem základu, na kterém vznikla.
- **Souřadnice** patří k orientované aktivní ploše před ořezem. Hranice
  obdélníků se ukládají jako podíly šířky a výšky. Transformace zahrne
  orientaci, případný posun výřezu a korekci objektivu. Zaokrouhlí se
  až při vykreslení. U starých lokálních filtrů zachovat jejich původní
  vazbu na výstupní obraz, dokud není ověřen přesný převod.
- **Odvozená data** lze kdykoli přepočítat. Klíč náhledu obsahuje zdroj,
  revizi, verzi rendereru, oblast, měřítko, cílový barevný prostor a režim
  zobrazení. URL objektu slouží pouze pro aktuální relaci. Historie
  nedrží pracovní pole Float32.

Starý projekt otevřít původní cestou včetně uloženého výsledku. Při prvním
převodu vytvořit vedlejší revizi. V IndexedDB zapsat nové prostředky a odkazy
jednou transakcí. Aktivovat až po úspěšném zápisu. Nedostatek prostoru,
přerušení nebo neznámá verze musí ponechat původní projekt čitelný. Při
úklidu započítat odkazy z projektů, variant, pracovní sady a obou směrů
historie včetně záplat. Uživatelský originál na disku se nikdy nepřepisuje.

## Cesta pixelu

1. **Dekódování**. Oddělit získání 16bitového RGB z LibRaw od tvorby PNG.
   Ověřit přenosovou funkci, orientaci, aktivní plochu a barevný prostor na
   referenčních RAW. U JPEG a PNG číst pro finální výstup originál včetně
   průhlednosti. Při chybě RAW nabídnout výslovný export náhledu s jeho
   rozměry. Tichý přechod na vložený JPEG by změnil zakázku.
2. **Barva a přesnost**. Jako první referenci zvolit lineární RGB s primárními
   barvami sRGB a Float32 na kanál. U známého profilu použít odpovídající
   převod, u chybějícího uvést předpoklad sRGB pro běžný RGB vstup. Nerozpoznaný
   profil ohlásit. Samotné přetypování 16bitových čísel nezaručuje linearitu.
   Obecný převod ICC a širší gamut zavést až s ověřenými barevnými terči.
3. **Zpracování**. Vyvážení bílé a expozici započítat jednou. Oddělit
   odšumění jasové a barevné složky, korekce objektivu, retuš, tónové
   křivky a lokální masky. U každé operace určit pracovní prostor a platný
   rozsah. Pro HSL a křivky definovat chování mimo rozsah včetně záporných
   hodnot. V testech vyžadovat konečná čísla před kvantizací.
4. **Výstup**. Ořez a zmenšení následovat samostatným výstupním doostřením.
   Profil s jiným poměrem stran zobrazit před exportem. Vodoznak vykreslit
   v cílové velikosti, poté převést do výstupního kódování. Kvantizovat až
   na konci. Pro JPEG zvolit podklad průhledných oblastí, u PNG zachovat
   alfu. Skutečný 16bitový export vyžaduje samostatný kodér a test načtení
   hodnot zpět. Osmibitový canvas k tomu nestačí.

## Náhled, export a paměť

Zachovat frontu s jedním probíhajícím a jedním nejnovějším požadavkem.
Rychlý náhled celé fotky může použít zmenšený podklad. Pro kontrolu ostrosti
v měřítku 1:1 vykreslit viditelnou oblast stejnou cestou jako plný export.
Zebru a další pomůcky kreslit až nad hotový náhled. Náhled vybraného
exportního profilu musí respektovat jeho vlastní ořez, rozměry a doostření.

Pro 6 000 × 4 000 px zabere samotné RGB16 přibližně 137 MiB, RGB Float32
275 MiB a RGBA8 dalších 92 MiB. Jde o výpočet velikosti polí, nikoli
měření procesu. Dvě RGB Float32 dlaždice 512 × 512 px potřebují dohromady
6 MiB bez okrajů. Výchozí velikost je návrh pro měření. Dlaždice samy
neodstraní paměť nutnou pro celý dekódovaný RAW ani pro výstupní kodér.

Nejprve implementovat referenční výpočet na CPU ve workeru. Globální statistiky
spočítat jednou pro snímek. Prostorovým filtrům dodat přesah podle poloměru
a složit jen střed dlaždice. Mezi dlaždicemi kontrolovat zrušení. Omezit počet
současně dekódovaných snímků podle měřené paměti. GPU přidat po porovnání
s referencí včetně návratu na CPU při ztrátě zařízení. Vše probíhá lokálně.

## Pořadí realizace a podmínky dokončení

| Krok | Co musí projít |
|---|---|
| 1. Bezpečné nové vyvolání | RAW → ořez → retuš → změna EV → Zpět → Znovu → restart. Stejná kompozice, pořadí a krytí vrstev, kontrolní součet originálu beze změny. Zahrnout otočený JPEG, neznámý výřez, zrušení a plné úložiště. |
| 2. Přesnost a barvy | Syntetický 16bitový klín zachová sousední hodnoty před výstupem. Ověřit průhledný PNG, mezní HSL, neutrální šedou a RAW z více fotoaparátů. Po změně algoritmu zůstane stará varianta dostupná. |
| 3. Shoda výstupu | Porovnat dlaždice s celým obrazem včetně švů, masky přes hranici, rohů a okrajů. U stejné CPU cesty požadovat shodné pixely výřezu 1:1 a bezztrátového výstupu bez překryvů. Ověřit samostatně skutečné uložené soubory v desktopové aplikaci. |
| 4. Výkon a automatické úpravy | Změřit první náhled, odezvu posuvníků, špičku paměti a dávku na stejném PC a stejných vstupech. Automatika může navrhnout editovatelné parametry jako jediný vratný krok. U dávky zachovat individuální ořezy a retuše. |

Změny přesnosti ani GPU nesmějí změnit výsledky cullingu. Před výchozím
zapnutím nového rendereru ověřit otevření kopie reálného starého projektu
a návrat k původnímu výsledku bez nutnosti znovu importovat fotografie.
