import type { Minion, SimulationInput, SideExtras } from '../../shared/types'
import { HANDLED_TRINKETS } from '../../shared/combatTrinkets'
import type { CombatSnapshot } from './logparser/entityTracker'
import type { CardIdMap } from './cards/cardNames'
import { withBaseCards } from './cards/baseCard'

export interface EnrichmentData {
    idMap: CardIdMap | null
    baseStats: Map<number, { wildcard: boolean }> | null
    combatTrinkets: Set<number> | null
}

// a golden (_G) változatot az alapkártyára képez
export function dbfIdIn(map: CardIdMap | null, cardId: string): number | undefined {
    if (!map) {
        return undefined
    }
    return map[cardId]?.dbfId ?? map[cardId.replace(/_G$/, '')]?.dbfId
}

export function buildSimulationInput(snap: CombatSnapshot, data: EnrichmentData): SimulationInput {
    const withWildcards = (board: Minion[]): Minion[] => {
        const marked = board.map(m => {
            const dbf = dbfIdIn(data.idMap, m.cardId)
            const base = dbf !== undefined ? data.baseStats?.get(dbf) : undefined
            return base?.wildcard ? { ...m, wildcard: true } : m
        })
        return data.idMap ? withBaseCards(marked, data.idMap) : marked
    }
    const withTrinkets = (side: SideExtras | undefined): SideExtras | undefined => side && {
        ...side,
        unmodeledTrinkets: (side.trinkets ?? []).filter(id => {
            if (HANDLED_TRINKETS.has(id)) {
                return false
            }
            const dbf = dbfIdIn(data.idMap, id)
            return dbf !== undefined && !!data.combatTrinkets?.has(dbf)
        }).length,
    }
    return {
        myBoard: withWildcards(snap.myBoard), enemyBoard: withWildcards(snap.enemyBoard),
        myTier: snap.myTier, enemyTier: snap.enemyTier,
        myHp: snap.myHp, enemyHp: snap.enemyHp,
        damageCap: snap.damageCap,
        mySide: withTrinkets(snap.mySide), enemySide: withTrinkets(snap.enemySide),
        preAttack: snap.preAttack,
        firstAttacker: snap.firstAttacker,
        turn: snap.turn,
    }
}
