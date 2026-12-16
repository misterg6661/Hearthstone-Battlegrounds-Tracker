import type {ParsedEvent} from "./lineParser";

// nyomon követett allapotok
export interface CombatState {
    phase: 'shop' | 'combat'    // aktuális phase
    turn: number                 // körszám 1től kezdve
    lastResult: 'win' | 'loss' | 'draw' | null  // utolso harc kimenete
    lastDamage: number           // kapott dmg (0 ha nem loss)
    isGameOver: boolean          // jatek vege?
}

export function initialState(): CombatState {
    return { phase: 'shop',
             turn: 1, lastResult: null,
             lastDamage: 0,
             isGameOver: false
    }
}

// minden esemény új állapotot ad vissza
export function applyEvent(state: CombatState, event: ParsedEvent) : CombatState {
    switch (event.type) {
        // az 1. shop-kör = új meccs (egy Power.logba több meccs is kerül) -> a játék vége nullázódik
        case 'SHOP_TURN_START':     return {...state, phase: 'shop', turn: event.turnNumber, isGameOver: event.turnNumber === 1 ? false : state.isGameOver}
        // Új harc kezdetén nullázzuk utsó eredmenyt
        // ha a harc végén nincs WIN/LOSS, lastResult null marad azaz draw a kör
        case 'COMBAT_TURN_START' :  return { ...state, phase: 'combat', turn: event.turnNumber, lastResult: null, lastDamage: 0 }
        case 'COMBAT_WIN' :         return {...state, lastResult: 'win', lastDamage: 0}
        case 'COMBAT_LOSS':         return {...state, lastResult: 'loss', lastDamage: event.damage}
        case 'GAME_OVER':           return {...state, isGameOver: true}
        default:                    return state
    }
}