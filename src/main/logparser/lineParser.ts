export type ParsedEvent = //parser altal ismert tipusok brav
 | {type: 'SHOP_TURN_START'; turnNumber: number}
 | {type: 'COMBAT_TURN_START'; turnNumber: number}
 | {type: 'COMBAT_WIN'}
 | {type: 'COMBAT_LOSS'; damage : number}
 | {type: 'GAME_OVER'}

// Csak a GameState.DebugPrintPower sorokra van szukseg ebben van jatekallapot valtozas
const GAMESTATE_REGEX = /GameState\.DebugPrintPower/
//TAG_CHANGE formátum: TAG_CHANGE Entity=<név> tag=<TAG> value=<érték>
const TAG_CHANGE_REGEX = /TAG_CHANGE Entity=(.+?) tag=(\S+) value=(\S+)/

export function parseLine(line: string, myName: string): ParsedEvent | null {
    if(!GAMESTATE_REGEX.test(line)) {return null;}

    const tagMatch = line.match(TAG_CHANGE_REGEX)
    if(!tagMatch) {return null}

    const entity = tagMatch[1].trim();
    const tag = tagMatch[2];
    const value = tagMatch[3];

    // A TURN tag ha páratlan  = shopping phase, ha páros = combat phase
    // A körszám a TURN értékéből: shopTurn = ceil(n/2), combatTurn = n/2
    if (tag === 'TURN' && entity === 'GameEntity') {
        const n = parseInt(value);
        if (n % 2 === 1) {
            return {type: 'SHOP_TURN_START', turnNumber: Math.ceil(n / 2)}
        }
        if (n % 2 === 0) {
            return {type: 'COMBAT_TURN_START', turnNumber: n / 2 }
        }
    }

    // A saját játékos nev alapjan szures
    if(entity !== myName) {return null}
    // BACON_WON_LAST_COMBAT: ha 1 nalunka  win
    if(tag === 'BACON_WON_LAST_COMBAT' && value === '1') return {type: 'COMBAT_WIN'}
    // DAMAGE_DEALT_TO_HERO_LAST_TURN: ha 0 draw, pozitív = kapott sebzés azaz loss
    if(tag === 'DAMAGE_DEALT_TO_HERO_LAST_TURN'){
        const dmg = parseInt(value);
        if(dmg > 0){
            return {type: 'COMBAT_LOSS', damage: dmg}
        }
    }
    // PLAYSTATE LOST / WON: jatek vege (WON = elso hely; az utolso harc utan sincs shop-kor)
    if (tag === 'PLAYSTATE' && (value === 'LOST' || value === 'WON')){
        return {type: 'GAME_OVER'}
    }
    return null;
}
