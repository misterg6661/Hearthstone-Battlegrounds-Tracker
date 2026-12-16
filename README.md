# BG Tracker

Valós idejű harcszimulátor és statisztika-overlay a Hearthstone Battlegrounds játékmódhoz.
A szakdolgozat („Monte Carlo alapú harcszimuláció és valós idejű statisztikák megjelenítése
a Hearthstone Battlegrounds játékmódhoz”, SZTE TTIK, 2026) elektronikus melléklete.

Technológiák: Electron, React, TypeScript, Vite, Vitest.
Támogatott rendszerek: Windows és macOS.

## Követelmények

- Node.js 20 vagy újabb. A tesztekhez és a méréshez ennyi elég.

Az alkalmazás futtatásához ezen felül:

- telepített Hearthstone (Battle.net kliens),
- Blizzard API kulcs a kártyaadatok letöltéséhez (lásd lent).

## Telepítés

```bash
npm install
```

## Tesztek futtatása

```bash
npm test
```

Az automatikus tesztek a `tests/` mappában vannak, és Hearthstone nélkül is lefutnak.

## A mérés megismétlése

```bash
npm run replay
```

A parancs a szakdolgozat 9. fejezetének eredményeit állítja elő. A rögzített harcok a
`tools/replay/harcok.json.gz` fájlban vannak, így a méréshez nem kellenek az eredeti
játéknaplók. A futás rögzített seeddel történik, ezért az eredmény minden gépen ugyanaz,
csak a futási idő függ a hardvertől.

## Az alkalmazás futtatása

1. **Blizzard API kulcs.** A kártyaadatokat az alkalmazás a Blizzard hivatalos API-jából
   tölti le. Kulcsot a https://develop.battle.net oldalon lehet létrehozni. A kulcsot
   környezeti változóban kell megadni:

   ```bash
   BLIZZARD_CLIENT_ID=<SAJAT_ID>
   BLIZZARD_CLIENT_SECRET=<SAJAT_SECRET>
   ```

   vagy az alkalmazás adatmappájában lévő `config.json` fájlban
   (`blizzardClientId`, `blizzardClientSecret`). Az első letöltés után az adatok helyben
   gyorsítótárba kerülnek.

2. **Indítás fejlesztői módban:**

   ```bash
   npm run dev
   ```

3. **Telepítő készítése** (Windowson `.exe`, macOS-en `.dmg`):

   ```bash
   npm run dist
   ```

Az alkalmazás első indításakor beállítja a Hearthstone `log.config` fájlját, hogy a játék
írja a `Power.log` naplót. Ha a Hearthstone ekkor már futott, újra kell indítani.

## HearthMirror

A lobbyban elérhető törzsek (tribe-ok) kiolvasásához az alkalmazás a HearthMirror könyvtárat
használja. Ez külső, zárt forráskódú könyvtár, ezért nem része a mellékletnek. A build
folyamat (`npm run build`, illetve `npm run dist`) automatikusan letölti a HearthSim
nyilvános GitHub-kiadásaiból:

- Windows: `native/windows/update-hearthmirror.ps1`
- macOS: `native/macos/update-hearthmirror.sh`

Ha a letöltés nem sikerül, az alkalmazás a telepített HDT, illetve HSTracker példányát
használja, ennek hiányában a törzseket a bolt kínálatából állapítja meg.

## Mappaszerkezet

| Mappa | Tartalom |
|---|---|
| `src/main/` | főfolyamat: naplókövetés, entitáskövetés, szimulátor, adatbázis-szinkron |
| `src/main/simulator/` | Monte Carlo harcszimulátor és a hatásregiszter |
| `src/renderer/` | React felület (overlay, kártyaböngésző) |
| `shared/` | a főfolyamat és a felület közös típusai és adatai |
| `native/` | platformfüggő segédprogramok (HearthMirror-helper) |
| `tests/` | automatikus tesztek |
| `tools/replay/` | a mérést végző visszajátszó szkript és a rögzített harcok |

## Figyelem: játékverzió

Az alkalmazás a Hearthstone 36.6.0 és 37.0.2 közötti verzióihoz készült. A 2026. december 1-jén
megjelent 37.2.0 és az újabb verziók megváltozott lapjait a hatásregiszter még nem követi.
Az alkalmazás ezekkel is elindul és eredményt jelenít meg, de a becslések pontatlanok lehetnek.
A tesztek és a mérés (`npm test`, `npm run replay`) erre nincsenek hatással, mert rögzített
adatokon futnak.