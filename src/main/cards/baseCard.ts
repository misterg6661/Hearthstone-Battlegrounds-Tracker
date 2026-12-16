import type { Minion } from '../../../shared/types'
import type { CardIdMap } from './cardNames'

export function withBaseCards<T extends Minion>(board: T[], map: CardIdMap): T[] {
    return board.map(m => {
        const c = map[m.cardId]
        if (c?.attack === undefined || c.health === undefined) {return m}
        return { ...m, base: { attack: c.attack, health: c.health, keywords: c.keywords ?? [] } }
    })
}
