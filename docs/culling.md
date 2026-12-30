# Lokální culling ve Studiu

Výběr fotografií běží ve vašem počítači bez modelu, API klíče a odesílání fotografií.
Engine `local-2.0` měří rozmazání hran v pixelech po celém záběru, obrysy předmětů
a vlastní technické metriky pro automatické označení ponechat, zkontrolovat nebo
vyřadit. Stejný postup platí pro JPEG z libovolného fotoaparátu, telefon i vložený
náhled RAW; značková metadata ostření se nečtou. Ruční rozhodnutí fotografa mají přednost.
Oproti [vydání 0.3.0](releases/0.3.0.md) se změnil výběr opakovaných záběrů. V editoru můžete podporovaný RAW
vyvolat samostatně přes LibRaw. Výběr nadále pracuje s vloženým JPEG.

## Jak zohlednit vlastní záměr

V panelu automatického výběru nastavte pro aktuální žánr vliv pohybu. Můžete nechat rozhodnout žánr a záměr, pohyb vynechat nebo upřednostnit akci či klid. Spusťte doporučení znovu. Volba platí po dobu otevření panelu a nemění ruční verdikty. Pohyb fotoaparátu může skóre ovlivnit.

V porovnání označte jeden motiv. **Najít motiv v sérii** hledá podobný výřez na dalších snímcích bez ručních rámečků. Potvrďte jen správné žluté návrhy přes **Změřit navrženou oblast**. Hledání počítá s posunem, změna měřítka nebo opakující se vzor může shodu znemožnit. Automatické porovnání ostrosti má dál přísnější podmínky včetně shody polohy.

## Prověřit návrhy

Po analýze otevřete **Prověřit návrhy** z Přehledu nebo v režimu Fotka po fotce.
Fronta začne chybami měření a staršími výsledky, pokračuje nejistými záběry a končí
návrhy na vyřazení. Technické důvody mají přednost před nadbytečnými kopiemi.
Pořadí uvnitř skupiny odpovídá sadě. Ručně posouzené fotky se do fronty nevracejí.

K snímek ponechá, R ho odloží do filtru Kontrola a X označí k vyřazení.
Ctrl+Z vrací poslední rozhodnutí. Dokončení kontroly neodstraní žádný soubor.
U částečně změřené sady nejdřív dokončete analýzu v režimu Celá sada.

## Director

Po analýze otevřete **Director**. Šipkami nahoru a dolů přejdete mezi momenty,
vlevo a vpravo mezi snímky. Klávesa C porovná aktuální fotografii až se třemi dalšími.
K snímek ponechá, R vrátí ke kontrole a X vyřadí. Tlačítko **Bez rozhodnutí**
vrátí na neuzavřený moment. **Upravit vybrané** otevře pouze ručně označené K.
Zpět obnoví předchozí sadu. Hvězdičky jsou samostatné návrhy.

## Výběr a prohlížení originálů

1. Po importu více fotek se otevře **Výběr** a místní
   analýza se spustí sama. Tlačítkem **Zastavit** přerušíte měření a už hotové
   výsledky zůstanou v sadě.
   Když měření na některé fotce spadne, Studio ho obnoví, fotku zkusí ještě jednou a pokračuje dalšími.
   Žánrový profil je volitelný a mění váhy technických metrik.
2. Po měření se otevře **Fotka po fotce**. **K** znamená ponechat,
   **R** zkontrolovat a **X** vyřadit. Volba se uloží a posune na další snímek;
   opakovaná stejná volba ji neruší. Šipky procházejí aktivní frontu, kterou lze vpravo
   filtrovat (**Vše / Kontrola / Vyřadit / Ponechat / Nerozhodnuté**).
   Klávesy: **Z** (nebo klik do snímku) otevře **Detail 1:1** rovnou na motiv/bod ostrosti,
   **M** přepíná mapu ostrosti, **C** porovná aktuální sérii vedle sebe, **Backspace** vrátí krok zpět,
   **Ctrl+Z** vrátí změnu a **?** ukáže přehled zkratek. Nad fotkou se zobrazují čitelná EXIF data
   (čas, clona, ISO, ohnisko). Tlačítko **Do editoru** dovolí pokračovat kdykoli; poslední rozhodnutí
   celé sady otevře shrnutí a **Projít znovu** zachová ruční volby.
3. **Odevzdám jako** v hlavičce nastavuje 100 %, tisk A4 nebo web a **Přísnost**
   (**Auto / Opatrný / Vyvážený / Přísný**) řídí prahy vyřazování — obojí okamžitě přepočítá
   návrhy bez nového měření. Režim **Auto** zvolí podle ostrosti a šumu sady **Opatrný** nebo **Vyvážený**
   (bez umělé kvóty vyřazených), **Přísný** volí jen fotograf. Po naučení z archivu se řídí
   [limitem chybných vyřazení](#limit-chybných-vyřazení). **Kde je ostro** ukáže mapu, pokud je optické měření dostupné.
   **Detail 1:1** otevře celý originál rovnou na 100 %.
4. Přepínač **Celá sada** otevře kontaktní arch (čisté fotografie s patičkou metadat pod obrazem),
   profil, záměr a sbalitelné technické detaily. Rozbalená série se otevírá nahoře v zorném poli.
   Kliknutím na fotografii nebo tlačítkem **Otevřít celou fotografii** otevřete celý
   původní obrazový soubor. Náhled jej nepřevádí ani znovu nekomprimuje.
   Pro souběžnou kontrolu označte tlačítkem **+** až čtyři fotografie a zvolte
   **Porovnat výběr**. Porovnání funguje i mezi snímky mimo automaticky nalezenou sérii.
5. Při otevření z mřížky výchozí pohled **Celý snímek** přizpůsobí fotografii oknu bez ořezu. Klikněte
   do snímku pro zobrazení na 100 %, použijte kolečko nebo tlačítka 100 / 200 / 400 %.
   Přiblíženou fotografii posunete tažením nebo šipkami; každou fotografii samostatně.
6. **0** vrátí celý záběr, **1** nastaví 100 % a **Esc** náhled zavře.
   Kliknutím vyberete aktivní snímek, ke kterému se vztahují **K / R / X**.

**100 %** zobrazí jeden pixel snímku na jeden fyzický pixel displeje a zohledňuje
škálování Windows. Vyšší zvětšení nedoplňuje nový obrazový detail. Prohlížení
nemění automatický verdikt ani původní soubor. Výjimkou je výslovné označení
hlavního motivu popsané níže.

## Označení hlavního motivu

V otevřené fotografii nebo porovnání zapněte **Označit hlavní motiv**, vyberte
velikost 128 / 256 / 384 px a klikněte na důležité místo. Zelený rámeček označuje
oblast, jejíž ostrost se změří v původním rozlišení a použije ve skóre.
Přepínačem **Nahrazovat oblasti / Přidávat oblasti** lze označit až čtyři
důležité detaily, například několik tváří, části produktu nebo místa v krajině.
Každou oblast lze jednotlivě odebrat; **Zrušit oblast motivu** odstraní všechny.
Číslo u oblasti je indikátor detailu 0–100, nikoli pravděpodobnost.

Při označení více oblastí určuje složku ostrosti nejslabší vybraný detail.
Ostrá jiná oblast či pozadí jej nezachrání. Slabé nebo nejisté měření vede
v běžném režimu ke kontrole. Označení se ukládá s fotografií a přežije opakování
i změnu technického profilu. Ruční K / R / X mají stále přednost.
Jde o vaše určení místa, ne o automatické rozpoznání subjektu.

V porovnání lze **Použít oblasti na porovnávané**: převezmou se stejné
normalizované polohy z aktivního snímku, nikoli automaticky sledovaný motiv.
Zkontrolujte, že rámečky odpovídají tomu, co chcete porovnávat. Regionální
pořadí série se použije jen při shodných rozměrech zdroje i výřezů, polohách,
počtu a ověřené obrazové podobnosti všech porovnávaných oblastí.
Pořadí potom vychází z označených detailů před celkovým skóre. Relativní návrh
vyřazení navíc vyžaduje samostatně silné známky rozmazání kandidáta a ostrou,
málo zašuměnou referenci. Samotný rozdíl dvou skóre nestačí.

## Fotografický záměr

**Záměr celé sady** přepočítá všechny hotové výsledky. V otevřené fotografii
lze nastavit **Záměr snímku** samostatně. Při různých nastaveních panel ukazuje
**Smíšené záměry**. Nastavení jednotlivých snímků se zachovávají při běžném
opakování i změně technického profilu.

- **Běžný technický výběr** zachovává technické kontroly a konzervativní návrhy.
- **Důraz na označené detaily** dovolí navrhnout vyřazení při silných měřitelných
  známkách rozmazání některé označené oblasti. Nízká textura nebo samotný šum
  takový návrh neopravňují. Bez označených oblastí platí běžné kontroly.
- **Záměrný pohyb** nezahrnuje ostrost a směrovou stopu do skóre ani nevyřazuje
  kvůli neostrosti. Kontrola expozice a ověřených totožných kopií zůstává.
- **Autorská volnost** a **Sada pro skládání** vypínají automatické vyřazování
  i automatické seskupování. Technická měření zůstávají dostupná; ruční volby
  fungují. Pro HDR, panorama nebo focus stacking je potřeba zvolit ochranu
  výslovně, jejich typ se automaticky nerozpoznává.

Série s různými záměry se automaticky nespojují. Důvod vyřazení rozlišuje
**Technickou vadu** od **Ověřené totožné kopie**. Tyto režimy jsou společné
pro fotografické žánry; nejde o univerzálně ověřené estetické hodnocení.

## Duplicity a nejistý detail

Podobný malý náhled nestačí pro automatický návrh nadbytečné kopie. JPEG/PNG
vyžadují shodu všech dekódovaných pixelů zdroje, RAW shodu SHA-256 původních
souborů. Pokud porovnání nemá dostatečný důkaz nebo přesáhne limit 64 megapixelů
pro dekódované porovnání, zůstane ke kontrole. RAW data se tím nevyvolávají.
Náhled a označený motiv navíc používají detail ve dvou měřítkách s korekcí šumu;
rozpor přidá důvod ke kontrole, nikdy sám nezpůsobí vyřazení.

## Opakované záběry

Kromě vad a ověřených kopií Studio navrhne vyřadit snímky, které jen opakují stejný
okamžik. Nemá žádnou kvótu ani cílový počet: kolik fotek odejde, plyne z obsahu zakázky.

Snímek odejde jen tehdy, když se přímo podobá snímku, který místo něj zůstává. Studio začne
nejlepším snímkem, ponechá ho a jako opakování označí jen záběry blízké časem i obrazem. Pak
pokračuje dalším nejlepším ze zbylých. Každý vyřazený snímek tak má konkrétní protějšek.

- **S časem pořízení** smí být protějšek nejvýš 5 s daleko (Přísný 10 s) a obraz se musí shodovat.
- **Bez času pořízení** (některé exporty ho v souboru nemají) rozhoduje podobnost obrazu a vzdálenost
  čísel v názvu souboru, včetně přechodu z 9999 na 0001. Studio na takové fotky upozorní, protože
  se tu mýlí častěji. Bez času i bez čísla v názvu opakování určit nejde.

V režimech Auto, Vyvážený a Přísný se při těsném sledu záběrů může jako opakování označit
i o něco méně podobný snímek. Rozhoduje rozdíl skóre v rámci sady a podobnost rozložení jasů.
Když na snímku s vyšším skóre motiv hůř vystupuje z pozadí, rozdíl skóre tuto výhodu ztrácí.
Do jedné sekundy nebo u sousedních čísel souborů Studio zkusí také malý posun záběru.
Opatrný obě rozšíření vypíná. Různé fotografické záměry se vždy posuzují odděleně.

V každém režimu Studio posuzuje dvojici jako odlišné záběry, když se většina výrazné změny
soustředí do malého výřezu. Může tak zachovat odlišné gesto před stejnou tribunou.
Porovnává zmenšený obraz a nerozpoznává výrazy, hráče ani míč. Jemný rozdíl mu může uniknout.
Příklady významu jediného snímku ukazuje [výběr fotografů AP](https://apimagesblogtemp.squarespace.com/ap-the-shot/2022/8/2/split-second-editing-down-to-the-very-best).

**Sport v režimu Auto a Vyvážený** při běžném technickém výběru bez naučeného profilu
porovnává každou dvojici přímo podobných záběrů. Sleduje celkové skóre, sílu detailu
po zohlednění šumu, oddělení motivu od pozadí a změnu obrazu před snímkem a po něm.
Každé hledisko má stejný hlas, shoda nedává bod ani jedné straně. Přednost má fotka,
která vyhrála víc takových porovnání. Pohyb fotoaparátu může výsledek ovlivnit.
Volba vlivu pohybu v panelu doporučení se dál týká jen doporučení.

Při remíze a v ostatních režimech rozhoduje technické skóre a případné osobní váhy.
Chybějící měření osobních kritérií u starší fotky nevyřadí profil u ostatních.
Při shodě skóre má přednost snímek
bez důvodu ke kontrole, potom pomáhá hustota detailů
v motivu oproti celému záběru. Když má podobný snímek hlavní objekt výrazně ostřejší
(aspoň o 0,3 px na výstupu), dostane přednost. U záměrného pohybu se tato přednost vypíná.
Snímek s technickou vadou ani ručně vyřazený okamžik nezastupuje: když snímek, který okamžik
zastupoval, vyřadíte ručně, vrátí se jiný. Ručně rozhodnuté fotky a snímky se záměrem skládání
se jako opakování nevyřazují. Originály na disku zůstávají beze změny.

**Prohodit.** Ve Fotce po fotce je vyřazené opakování vidět vedle snímku, který zůstává. Klávesa
**P** nebo tlačítko **Prohodit** je vymění, stejně v detailu 1:1 (**Z**). Druhé stisknutí nebo
Ctrl+Z výměnu vrátí. Ostatních okamžiků se výměna nedotkne.

Jak blízké snímky se berou jako opakování, řídí **Přísnost**. Auto používá střední hodnotu.
Při přepočtu uložených měření z 26 zakázek (20 sportovních, 5 515 fotek, 767 vydaných)
jsme pro všechny použili profil Sport, výstup 100 % a čas pořízení bez osobních vah.
Stejný archiv sloužil i při ladění pravidel.

| Přísnost | Vyřazeno celkem | Jednotlivé zakázky (nejméně / střed / nejvíc) | Vydaná fotka mezi vyřazenými | Zůstala vydaná fotka nebo snímek do 5 s od ní |
|---|---|---|---|---|
| Opatrný | 24,3 % | 5 / 21 / 40 % | 20,6 % | 99,9 % |
| Auto | 39,9 % | 7 / 34 / 60 % | 32,7 % | 99,5 % |
| Přísný | 49,0 % | 21 / 46 / 66 % | 43,7 % | 91,4 % |

Poslední sloupec měří jen časovou blízkost. Snímek pořízený o vteřinu později může ukazovat
jinou situaci. Výsledky nelze přenést na sady bez času pořízení.

Pro porovnání s volbou fotografa umí `node scripts/culling-archive-replay.mjs --pairs`
na lokálním archivu spočítat, jak často z dvojice zůstal právě vydaný záběr. Započítá
jen dvojice s jedním vydaným snímkem. Jeden ponechaný snímek může zastupovat několik dalších.
V režimu Auto zůstal vydaný snímek v 272 ze 488 takových dvojic. Před potvrzením výběru
proto zkontrolujte důležité série.

## Opakovaný běh

Běh lze zastavit. Při dalším spuštění se hotová měření použijí znovu, i po restartu
aplikace; skóre a série se přepočítají. Měření je uložené u fotky v pracovní sadě
nebo projektu. Nová verze měření, jiné označené oblasti a **Přeměřit vše** vynutí
nové měření. Znovu importovaný soubor se měří znovu: shodný název neznamená totožný obsah.

**Použít výběr a otevřít editor** po jednom potvrzení odebere vyřazené z pracovní
sady a pokračuje do úprav. Zrušení potvrzení zachová celou sadu; **Zpět** v editoru
obnoví snímky včetně skóre, verdiktů a vysvětlení. Původní soubory na disku zůstávají zachované.

## Automatické měření bez označování

Bez ručně označených oblastí se ostrost měří na mřížce výřezů 128 × 128 px přes celý
záběr (12 podél delší strany) v původním rozlišení. Z profilu hran se čte poloměr
rozmazání v pixelech, nezávisle na kontrastu a množství textury. Jde o odhad
z pixelů, nikoli rozpoznání žánru nebo skutečného hlavního motivu.

O vyřazení kvůli neostrosti rozhoduje jediné číslo: rozmazání nejostřejšího změřeného
místa. Hranice ve 100 % je 1,3 px (Opatrný), 1,2 px (Vyvážený) a 1,1 px (Přísný).
Jediné ostré místo vyřazení zablokuje. Kde chybí měřitelné hrany, platí dál pravidla z textury.
Ručně označené oblasti mají přednost. Ověřené totožné kopie lze také automaticky vyřadit.

**Ostření za objektem.** Obrys předmětu nese neostrost toho, co stojí vpředu. Když je
většina obrysů měkká a textura vedle nich ostrá, ostření nejspíš skončilo za hlavním
objektem (reklama, síť, divák v popředí). Od podílu 90 % jde snímek ke kontrole.
K vyřazení ho Studio navrhne, jen když zároveň ani jinde není plně ostrý:

| Přísnost | Podíl měkkých obrysů | Rozmazání záběru | Vyřazeno | Z toho vydaných |
|---|---|---|---|---|
| Opatrný | 85 % | 0,6 px | 43 | 1 |
| Vyvážený | 80 % | 0,6 px | 87 | 2 |
| Přísný | 75 % | 0,5 px | 194 | 13 |

Vyřazení ani upozornění neplatí, když je změřený hlavní objekt ostřejší než jeho okolí (aspoň o 0,15 px).
Ve vzorku to vyvrátilo 12 z 25 takových vyřazení. V deseti prohlédnutých v detailu 1:1 byl hráč pokaždé
ostřejší než pozadí. Tabulka je naměřená ještě bez této pojistky, vyřazených je proto ve skutečnosti méně.

Měřeno na 26 zakázkách jednoho fotografa (5 515 fotek, 767 vydaných, tedy 14 %).
S hranicemi zvolenými vždy na 25 zakázkách a použitými na zbylé vyšlo 94 vyřazených,
z toho 5 vydaných. Limit chybných vyřazení se na toto pravidlo nevztahuje.

**Neostrý hlavní objekt.** Studio najde hlavní objekt podle barvy: hráč se liší od barev
svého řádku (trávník, reklamy, tribuna tvoří vodorovné pásy) i od nejbližšího okolí.
Na ostrosti hledání nezávisí, takže najde i rozmazaného hráče. Potom porovná šířku jeho
obrysů s obrysy okolí. Rozhoduje nejostřejší čtvrtina, na obou stranách je potřeba aspoň
15 obrysů. Vyřazení navrhne, když má objekt rozmazání aspoň 1,2 px a okolí je ostřejší:

| Přísnost | Okolí ostřejší o | Vyřazeno | Z toho vydaných |
|---|---|---|---|
| Opatrný | 0,5 px | 56 | 0 |
| Vyvážený | 0,3 px | 102 | 2 |
| Přísný | 0,2 px | 145 | 5 |

Měřeno na náhodných 2 058 fotkách ze stejných 26 zakázek, 286 z nich vydaných. S hranicemi
zvolenými na 25 zakázkách a použitými na zbylé vyšlo 102 vyřazených, z toho 3 vydané.
Pro tisk A4 a web se hodnotí zmenšený výstup, takže pravidlo zasáhne méně nebo vůbec.
Limit chybných vyřazení se na něj nevztahuje.

Objekt s rozmazáním nad 1,2 px Studio neoznačí za ostrý. Od 1,5 px snímek pošle ke kontrole, i když
okolí ostřejší není. Samo ho kvůli tomu nevyřadí: takové fotky byly vydané stejně často jako jiné.

Není to rozpoznávání osob. Mýlí se hlavně u portrétů s hladkou pletí a u fotek, kde je
nejvýraznější barva jinde než hlavní objekt. Sady vyhodnocené dřív je potřeba změřit znovu.

**Co samo nevyřazuje.** Přepaly, utopené stíny, nízký kontrast a šum zůstávají důvodem
ke kontrole. Mezi 100 nejhoršími fotkami archivu podle každého z těchto měření bylo
5 až 28 vydaných, náhodou by jich bylo 14. Vyřadí se jen prázdný nebo úplně zničený snímek.

**Tmavá a přepálená scéna.** Malý světlý objekt na černém pozadí (Měsíc, hvězdy)
ani malý tmavý objekt v přepáleném nebe (pták) se nevyřadí kvůli expozici.

Automatika může minout malou ostrou tvář. Nerozpoznává oči, výraz, rozhodující
okamžik ani autorský záměr. Na archivu zakázek navrhla vyřazení i u několika vydaných
fotek, hlavně z eventů v cíli 100 %; X je proto návrh, ne smazání. Pro záměrný pohyb,
uměleckou volnost a skládání použijte odpovídající záměr.

## Limit chybných vyřazení

V režimu **Auto** lze nastavit, kolik vydaných fotek smí pravidlo neostrosti nejvýš
vyřadit: 0,5 / 1 / 2 / 3 %. Výchozí je 1 %. Studio k tomu potřebuje starší zakázky:

- **Naučit z celého archivu…** v panelu **Automatický výběr** projde vybranou složku.
  Každá zakázka v ní potřebuje složku `RAW` a vedle ní složku s vydanými fotkami.
  Fotky se jen čtou. Měření lze zastavit; dokončené zakázky zůstanou započítané
  a příště se neměří znovu.
- Uložené jsou jen počty fotek nad jednotlivými hranicemi rozmazání, pro každý žánr zvlášť.
  Žádné fotky ani názvy.
- Studio vybere nejnižší hranici rozmazání, která by na těchto zakázkách limit dodržela.
  Pod volbou ukáže, kolik fotek by se vyřadilo a kolik z nich bylo vydaných.
- Limit 1 % potřebuje aspoň 100 vydaných fotek, limit 0,5 % aspoň 200. Do té doby platí obecné nastavení.

Limit se týká jen neostrosti. Je to výsledek na starších zakázkách, ne záruka pro novou sadu.

Ověření na 26 zakázkách jednoho fotografa (5 515 fotek, 767 vydaných, výstup 100 %).
Každá zakázka se hodnotila limitem naučeným z ostatních 25:

| Nastavení | Vyřazeno | Z toho vydaných |
|---|---|---|
| Auto ve verzi 0.2.3 | 1 222 (22,2 %) | 164 (21,4 %) |
| Auto bez archivu | 79 (1,4 %) | 6 (0,8 %) |
| Limit 1 % | 87 (1,6 %) | 8 (1,0 %) |

V nejhorší zakázce limit 1 % vyřadil 13 % vydaných fotek; u malých zakázek je to jedna
fotka. Čísla nezahrnují duplicity a neplatí pro jiné fotografy ani žánry.

Přepočet: `node scripts/culling-archive-measure.mjs <archiv>` jednou změří archiv
a uloží jen čísla do ignorované složky `output/safeguard`,
`node scripts/culling-archive-replay.mjs` nad nimi přepočítá pravidla.

## Automatický výběr

Panel **Automatický výběr** vybere zadaný počet fotek. Kombinuje 25 kritérií z pixelů
(oddělení a ostrost objektu, světlo, barvy, kompozice, plocha pleti, postavy ve scéně);
o pořadí nikdy nerozhoduje jedna vlastnost. Váhy kritérií se učí jen z rozhodnutí
daného fotografa, pro každý žánr zvlášť, ze dvojic fotek téže zakázky: vybraná proti
nevybrané. Kritéria se porovnávají uvnitř zakázky, takže světlo a místo focení
mezi zakázkami nerozhodují.

- **Naučit z mých rozhodnutí** použije aktuální K (vybráno) a X (nevybráno).
- **Naučit ze starší zakázky…** projde složku originálů a složku vydaných fotek;
  párují se podle názvu bez přípony včetně předpon `edited_`, `autopilot_` a variant jako
  `Web_edited_`. Varianty téže fotky se započítají jednou, kontaktní arch se přeskočí.
  Nejednoznačné názvy nebo nespárované výstupy učení zastaví. RAW se měří z náhledu.
- **Vybrat automaticky** seřadí fotky, které nejsou vyřazené, a vybere zadaný počet.
  Výchozí počet odpovídá podílu fotek, které fotograf v daném žánru obvykle ponechá.
  Nejdřív nabídne jeden snímek z každého momentu. Zbylá místa doplní podle skóre.
- Vybrané fotky mají hvězdičku; detail ukáže kritéria, která rozhodla.
  Výběr nemění K/R/X a nic nevyřazuje.
- Profil se ukládá v místním profilu aplikace: jen váhy, žádné fotky ani názvy.
  Stejná zakázka se nezapočítá dvakrát. **Zapomenout profil** smaže profil žánru.

Ve verzi 0.2.0 na dvou sportovních sadách se 227 snímky obsahovalo 78 návrhů
13 z 39 odevzdaných fotografií. Náhodný výběr by v průměru zahrnul 13,6.
Osm odevzdaných snímků vyřadil technický filtr. Projděte i vyřazené snímky.

Starší měření verze 0.1.9 na archivu 29 zakázek (5 556 fotek, 779 vydaných) mělo jiný postup.
Každá zakázka se hodnotila profilem naučeným z ostatních zakázek stejného žánru.
Výběr dvojnásobné velikosti obsahoval 283 vydaných fotek, náhodný 260; AUC 0,53.
Myšlenky kritérií vycházejí z literatury o hodnocení fotografií (Ke a kol. 2006,
Luo a Tang 2008, Hasler a Süsstrunk 2003, Kovač a kol. 2003), párové učení z osobního
řazení fotek (Yeh a kol. 2010); implementace je vlastní.

## Co měření znamená

Automatika měří náhled do 768 px a u větších snímků až devět pevných výřezů
384 × 384 px bez zmenšení. Podle struktury náhledu doplní nejvýše čtyři další
výřezy mimo již vzorkované oblasti. Každý se ověří v původním rozlišení.
Pokud nejsou dostupné ruční ani automatické oblasti, používají skóre a reference série pevnou mřížku. Doplňkové výřezy
mohou zablokovat návrh na vyřazení; při měkké mřížce zůstane výsledek ke kontrole
s vysvětlením rozdílů mezi oblastmi. Ostré pozadí samo neprokazuje zaostření subjektu.
Malý ostrý subjekt může i toto omezené měření minout. Důležité místo si proto
lze zkontrolovat v celé původní fotografii.
Výrazně měkké původní detaily lze navrhnout k vyřazení i tehdy, když zmenšení
rozdíl zakryje. V ověřené sérii takový návrh vyžaduje srovnatelné rozměry zdrojů,
dostatek měření, nízký šum, samostatně slabý detail kandidáta a ostrou referenci.
Ostrý naměřený výřez kandidáta takové relativní vyřazení blokuje.

Skóre 0–100 není pravděpodobnost dobré fotografie. Culling nerozpoznává oči,
výraz, rozhodující moment ani správnost zvoleného subjektu. Jedna kalibrační
sada 114 sportovních JPEGů nestačí pro závěry napříč žánry a fotoaparáty.
Výběr jednoho fotografa se nepřenáší do univerzálních pravidel vkusu ani vah
enginu. Neexportovaný snímek není automaticky vadný; může jít o další použitelný
moment nebo omezení délky galerie. Ruční K/R/X mají přednost před automatikou.

U RAW se měří a prohlíží **vložený JPEG náhled**, nikoli senzorová data.
Kontrola detailu používá obrazový zdroj z importu, nikoli pozdější úpravy nebo retuš.
Celé Studio běží bez modelů a bez připojení k internetu. [Připojení a data](../README.md#připojení-a-data).

## Změny — 24. prosince 2026: neostrost jen podle nejostřejšího místa

- Pravidlo směrového rozmazání platí jen pro známý objekt. Ten Studio bez modelu neurčuje,
  proto dnes kvůli pohybu nic nevyřadí. Předtím měřilo i rozostřené pozadí a na archivu
  vyřazovalo vydané fotky stejně často jako ostatní.
- Auto už samo nevolí Přísný.
- Limit chybných vyřazení naučený z vlastních zakázek.
- Ostření za objektem vyřazuje, když ani jinde není snímek plně ostrý.
- Volba **Ze série nechat jeden snímek** (později nahrazená hledáním opakovaných záběrů) a spolehlivější hledání sérií.

Auto, výstup 100 %, 26 zakázek: 166 vyřazených z 5 515 (3,0 %), z toho 8 ze 767
vydaných (1,0 %). Bez ostření za objektem to bylo 79 a 6.

**Neostrý hlavní objekt** (`utils/cullingSubject.ts`) nově vyřazuje. Na náhodných 2 058 fotkách
archivu, Vyvážený, výstup 100 %: 164 vyřazených místo 66, z toho 6 vydaných místo 4 (z 286).

## Změny — 5. prosince 2026: bez modelu, ostření za objektem a automatický výběr

- Odstraněn model U²-NetP a ONNX Runtime; mřížka optiky měří celý záběr bez masky objektu.
- Ostření za objektem podle obrysů předmětů, jen ke kontrole.
- Malý světlý objekt na černé a malý tmavý objekt v přepalu se nevyřazují kvůli expozici.
- Automatický výběr podle 25 kritérií s vahami naučenými z rozhodnutí fotografa.

Sekce níže jsou historický záznam; zmínky o modelu se týkají tehdejších verzí.

## Změny v aktuálních zdrojích — 21. listopadu 2026: automatická přísnost a přesnější vyřazování

Dosavadní pravidla `local-2.0` posílala většinu neostrých nebo pohybem mázlých snímků
pouze do **Kontroly** kvůli příliš přísným vetům (jeden ostrý bod z 96–120 dlaždic, nízký
strop šumu pro vyšší ISO, nevyužité směrové biny pohybu).

- **Přísnost (`Auto / Opatrný / Vyvážený / Přísný`)**: výchozí **Auto** deterministicky
  vyhodnotí optickou ostrost, šum a série celé sady (bez pevné kvóty vyřazení) — pro ostrou
  denní sérii zvolí **Přísný**, pro šero/vysoké ISO nebo malou sadu **Opatrný**, pro smíšené
  podmínky **Vyvážený**. Ruční přepnutí přepočítá verdikty okamžitě bez nového měření.
- **Směrový pohybový máz**: `opticalMotionBlur` vyhodnocuje 4 směrové biny (`subjectDirection`),
  takže horizontální/vertikální švih už nemaskují hrany rovnoběžné se směrem pohybu. Záměr
  *Záměrný pohyb*, *Autorská volnost* a *Sada pro skládání* zůstávají chráněné.
- **Back-focus a optické porovnání sérií**: ve **Vyváženém** a **Přísném** režimu lze vyřadit
  silně mimo zaostřený objekt i vedle ostrého pozadí a opticky výrazně měkčí varianty v ověřené
  sérii vedle ostrého reprezentanta. Strop šumu pro vyhodnocení neostrosti zohledňuje běžné vyšší
  ISO (extrémní šum zůstává v kontrole).
- **Fotografické UX**: filtr fronty ve Focus režimu, porovnání série (`C`), 1:1 lupa rovnou na
  motiv (`Z` nebo klik), EXIF proužek, kontaktní arch bez textů přes obraz a klidnější temná komora.

## Změny local-2.0 — 14. listopadu 2026: optická ostrost

Dosavadní ostrost vycházela z energie Laplaceova operátoru. Ta neodliší hladký
povrch (dres, pleť, obloha) od rozmazaného: na kalibrační sadě poslala ke kontrole
desítky ostrých snímků a jeden zjevně rozmazaný ponechala.

Nový modul `utils/cullingOptics.ts` měří **poloměr rozmazání hran v pixelech**.
Přes hranu má gradient tvar Gaussovy křivky, jejíž šířka je rozmazání; šířka se čte
z tvaru profilu (vážená parabola přes logaritmus pěti vzorků), takže kontrast hrany
ani množství textury výsledek nemění. Počítají se jen rovné, osamocené hrany:
dva body podél hrany musí nést tutéž hranu a protilehlá hrana nesmí ležet blíž
než šest kroků. Tenké čáry, tečky potisku a šum by jinak vycházely ostřejší,
než skutečně jsou. Silné rozmazání se dočte ze zprůměrovaných pixelů (2× a 4×);
zprůměrované pixely ale nikdy nesmí ohlásit ostrost.

Měří se pravidelná mřížka 12 dlaždic 128 × 128 px přes celý záběr a až 24 hustších
dlaždic uvnitř objektu nalezeného modelem. Objekt i pozadí zastupuje druhá
nejostřejší dlaždice, aby jedna náhodná hrana ani jedna rozmazaná končetina
nerozhodovaly. Ploché dlaždice (obloha, stěna) se přeskočí.

**Výstup 100 % / Tisk A4 / Web** určuje, pro jakou velikost se ostrost posuzuje
(originál, 3600 px, 2048 px na delší straně). Stejný snímek může být na webu ostrý
a ve 100 % vadný. Přepnutí jen přepočítá verdikty, nepřeměřuje fotografie.

Pravidla (bez ručně označené oblasti; ta má vždy přednost):

- Objekt ostrý pro zvolený výstup (≤ 1,0 px): důvod „Hrany objektu jsou ostré“,
  ruší rizika z energie textury a **blokuje** návrhy vyřazení z texturových pravidel.
- Objekt měkký, jinde ostré místo: kontrola „Ostrost leží jinde než na nalezeném
  objektu“. Nikdy vyřazení: model nemusí najít zamýšlený subjekt.
- Objekt měkký a nic ostrého: kontrola.
- Vyřazení jen tehdy, když je rozmazané vše: i druhá nejostřejší a zároveň
  nejostřejší jednotlivá dlaždice celého záběru (> 1,4 px, resp. > 1,0 px).
- Ve skóre nahrazuje změřené rozmazání ostrost z textury; u „ostrost jinde“ se
  použije průměr objektu a nejostřejšího místa.

Detail snímku ukazuje mapu rozmazání přes náhled (zelená ostré, oranžová měkké,
červená rozmazané, bílý okraj = dlaždice objektu) a hodnoty v pixelech výstupu,
včetně údaje „Ostré do“ (největší delší strana, při které snímek ještě působí ostře).

Analýza běží na strojích se šesti a více vlákny ve dvou souběžných workerech
(každý drží jeden dekódovaný originál, u 21 MP asi 85 MB).

### Ověření

- Prahy jsou kalibrované na 24 fotografiích s vizuálně posouzenými výřezy 1:1
  (Canon 5616 × 3744, sport): ostré objekty 0–0,9 px, měkké od 1,1 px.
  Jedna sada a jeden fotoaparát nestačí pro obecné závěry.
- Syntetické testy: známé Gaussovo rozmazání 0 / 1 / 1,5 px se změří
  v tolerancích, výsledek nezávisí na kontrastu ani hustotě hran, pohyb je
  vidět v orientaci.
- Kalibrační sada 114 JPEGů: `local-1.9` 81 ponechat / 28 kontrola / 5 vyřadit,
  `local-2.0` 92 / 18 / 4. Z kontroly odešlo 21 ostrých snímků (např. 9888, 9891,
  9947, 9951, 9953, 9955), ke kontrole přibyl rozmazaný 9945, který starší
  engine ponechal. Vyřazení 9913, 9922, 9933 a 9962 zůstala; 9917 je změřeně
  ostrý (0,85 px), proto už vyřazený není. Při výstupu Web: 105 / 9 / 0.
- Tvrdý test falešného vyřazení: 18 publikovaných snímků ze zápasu Sigma –
  Mladá Boleslav = 18 ponechat, 0 vyřadit. Jsou to oříznuté exporty s doostřením
  z Digital Photo Professional; doostření zužuje hrany, proto u nich měření
  často ukazuje 0 px.
- Originály beze změny (SHA-256), žádné externí požadavky, žádné chyby stránky.
- Čas na 114 fotek, i5-11400H: auditní skript s jedním workerem
  `local-1.9` 215 s, `local-2.0` 265 s; běh v rozhraní `local-2.0` se dvěma
  workery 166 s (1,46 s na snímek). Optické měření samo trvá zhruba 0,2–0,4 s
  na snímek.

Měření neví, který objekt je pro fotografa důležitý, nerozezná záměrné
rozostření od chyby (pro to slouží záměr Pohyb / Kreativní) a u silně
doostřených exportů nedokáže rozlišit ostré od doostřeného měkkého.

## Změny local-1.9 — 7. listopadu 2026

Malý motiv na bílé či černé ploše už nestačí k návrhu „prázdný snímek“.
Celý náhled musí být oříznutý do světel nebo stínů; měřitelná struktura
v původních výřezech tento návrh blokuje. Třináct nových regresních případů
zahrnuje výchozí nastavení i všechny technické profily, jediný neklipovaný
pixel a detail ztracený při zmenšení. Jde o technickou ochranu, nikoli
rozpoznání fotografického záměru.

Měření šumu používá předem přidělené pole a nativní číselné řazení.
Model používá standardní WASM runtime s jedním vláknem. Na 12 shodných JPEGech
se zachovaly všechny metriky, skóre a verdikty. Medián měření po prvním
snímku klesl z 2,025 na 1,854 s na jednom místním počítači. Není to garance
rychlosti na jiném hardwaru. Sestavení velké sady zatím stále trvá dlouho;
samotná optimalizace metrik neřeší cenu inference modelu.

Seznam členů série se připravuje jednou pro celou sadu. Pohyb klávesami
posouvá aktivní kartu do viditelné části mřížky. Podrobné výsledky a omezení:
[měření výkonu](culling-performance-2026-11-07.md).

## Ověření local-1.8 — 1. listopadu 2026

Prošly kontroly TypeScriptu, 234 testů v 29 souborech, webový/PWA i desktopový
frontend a sestavení Windows EXE a NSIS instalátoru 0.1.7. Automatický výběr
prošel v produkčním webovém buildu i konečném Windows EXE s ověřeným odděleným
profilem: měření objektů, návrhy podle rozmazání a totožných kopií, zrušení i
přijetí systémového potvrzení, editor a obnovení přes Zpět včetně výsledků.
Kontrolní součty testovacích originálů zůstaly stejné. Externí požadavky cullingu
a chyby stránky byly nulové. U²-NetP se spouští v jednom WASM vlákně uvnitř workeru;
tím se řeší uváznutí vnořených vláken na zabaleném originu WebView2.

Uložený běh nové automatiky na 251 RAW náhledech našel použitelné automatické
oblasti u 246 snímků, bez nedostupného modelu: 196 ponechat, 40 kontrola,
15 vyřadit. Originální soubory měly stejné kontrolní součty. Jde o jednu
neoznačkovanou sadu, nikoli obecnou přesnost nebo shodu s výběrem fotografa.
[Aktuální vydání 0.3.0 a rozsah ověření](releases/0.3.0.md) · [Snímky rozhraní](../demo-screenshots/README.md)

## Historické ověření enginu local-1.5

Prošlo 155 testů, TypeScript a kontrola rozhraní v Chromiu. Syntetický případ
ověřuje ostrý detail mezi původními výřezy, zachování návrhu u plošně měkkého
zdroje, stejné skóre při přidání doplňkového detailu a bezpečné reference série.
Ruční volby, přepočet profilu, zastavení a potvrzené odebrání ze sady prošly
kontrolou přes rozhraní.
Stejná kontrola prošla také v nainstalované aplikaci WebView2 s odděleným
profilem. Webový i desktopový frontend a Windows NSIS balíček byly sestaveny.
Místní aktualizace zachovala kontrolní součty všech 341 existujících souborů
IndexedDB/localStorage; nainstalované EXE odpovídalo obsahu ověřeného instalátoru.
Metadata balíčku zůstávají 0.1.3, veřejné vydání nebylo změněno.

Na dvou místních sportovních RAW sadách (146 a 81 snímků) se porovnávaly stejné
vložené JPEG náhledy s 39 odpovídajícími snímky ve fotografově finálním exportu.
Před opravou měly tři z těchto 39 snímků návrh vyřadit, po opravě žádný.
Počet návrhů ponechat se nezměnil; rozdíly se přesunuly ke kontrole.
Na původní sadě 114 JPEGů se návrhy změnily z 94 / 13 / 7 na 94 / 19 / 1
(ponechat / kontrola / vyřadit). Všechny SHA-256 původních 341 souborů zůstaly
shodné; síťové požadavky cullingu i chyby stránky byly nulové.

Jde o tři sportovní sady a výběr jednoho fotografa. Exportované snímky nejsou
univerzální kladné štítky a neexportované snímky nejsou záporné štítky. Tato čísla
proto nevyjadřují obecnou přesnost ani rozpoznání vhodného okamžiku.

## Předchozí oprava local-1.4

Prošlo 147 testů, kontrola TypeScriptu, webový i desktopový build. Náhled byl
ověřen v Chromiu i nativním WebView2: stejné bajty jako importovaný originál,
celý snímek bez ořezu, zoom, posun, porovnání čtyř fotografií a ruční volby po
opakovaném běhu. Během cullingu nebyly síťové požadavky ani chyby stránky.

Stejná sada 114 sportovních JPEGů měla před opravou 94 ponechat / 17 kontrola /
3 vyřadit, po opravě 94 / 13 / 7. Všechna SHA-256 původních souborů zůstala
shodná. Jde o jednu kalibrační sadu; tato čísla nevyjadřují obecnou přesnost.

[Předchozí vydání 0.1.3](releases/0.1.3.md) · [Přehled dokumentace](README.md)
