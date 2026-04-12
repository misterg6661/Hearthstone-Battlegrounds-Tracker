## Hearthstone Battlegrounds Tracker

> Kedves látogató! 
> Eme repository a szakdolgozatomnak lett létrehozva ami, egy Hearthstone Battlegrounds tracker megvalósítása. Ide fogom feltölteni majd a forráskódokat, külön leírattal, miket használok, milyen technólógiákkal, és hogyan működik maga a program. Ebben a leírásban mindig jelezve lesz amikor egy új feltöltés történt.


**Frissítések:**
  Ui kinézet, és card browser alapjai elkészítve, cardbrowser nincs szűrve még ezért hero-nevek is vannak benne update április 14-én élesedik szóval 15-én lehet kezdeni a lényegi munkát!!!.

**Projekt célja:**
> A szakdolgozat célja egy olyan Hs* Bg* tracker lefejleszése ami, minden csata elején egy overlayen kiírja, hogy mennyi esélyed van az adott kört megnyerni / elveszíteni / döntetlent játszani. Emelett az elérhető kártyák amik az adott lobby-ban benne vannak, ezek között lehessen filterezni több szürő szerint. A program kövesse le, minden permanens buffot, és tartsa számon ezeket az overlayen. Ezek a következőek lehetnek:

 - Spell buff
 - Blood gem buff
 - Extra gold next turn
 - Free refresh avaliable 

> Későbbiekben ami már nem a szakdolgozathoz fog tartozni, a program nyilvánossá tétele a játékosok számára amit majd weboldalról lehet letölteni, és telepíteni még meg nem határozott ellenárért cserébe.

 
 **Megvalósítás:**

> Az adatokat amivel dolgozni szeretnék egy [filename.log] fájlból fogom kiolvasni, ezt a Hs mindig akkor hozza létre amikor elindítjuk a játékot vagy akkor amikor az első meccsbe belépünk. Ebből a fájlból minden szükséges adatot ki tudunk olvasni, ezzel megadva a kódnak minden szükséges információt, hogy tudja futtatni a szimulációkat, és visszaadja a megfelelő százalékos esélyeket. Innen tudjuk kiolvasni, hogy melyik kártyák érhetőek el, milyen buffok történtek amik csak updatelik a számlálóinkat.

**Tech stack:**
 - Az Electron a main process log parsingolásához, és renderelés
   feldolgozása az UI-hoz. 
 - Electron builder (installer generálás dmg & exe)
 - React & Typescript: UI komponensek megvalósítása
 - Vite: gyors buildelés és fejlesztői környezet
 - Stats adatbázis: a statisztikák mérésére adatbázis

**Ütemezés:**
 1. 2026 március: Tématerv leadása. ✅
 2. 2026 március-április: Megvalósítás kutatása, fejlesztői környezet
    helyes felállítása git-repo létrehozása ✅
 3. 2026 április: A játék következő nagy frissítésnél a fejlesztés
    elkezdése, (Kb április közepéig várható pontos dátum még nincs) ⏰
 4. 2026 május: A játék fejlesztése haladás nyomonkövetése Git-en,
    dokumentáció írása
 5. 2026 június: Megfelelő adatbázis felállítása és fejlesztése.
 6. 2026: júliús: Fejlesztés, tesztelések végrehajtása, program
    működésének ellenőrzése
 7. 2026: Szeptember: Fejlesztés, optimalizálás, bug/glitchek szűrése,
    tesztek futtatása
 8. 2026 október-december: Szakdolgozat megírása és leadása és esetleges
    hibák javítása

**Rövidétések:***
  - Heartstone = Hs
 - Battleground = Bg
 -  ✅ = kész
 - ⏰ = Jelenlegi rész amin dolgozom

	
