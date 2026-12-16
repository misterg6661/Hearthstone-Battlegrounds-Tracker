import { fetchBgCards } from './cardFetcher'
import { getCardIdMap, type CardIdMap } from './cardNames'
import { dbfIdIn } from '../simulationInput'

interface CardData {
    idMap: CardIdMap | null
    baseStats: Map<number, { attack: number; health: number; wildcard: boolean }> | null
    tribes: Map<number, string[]> | null
    combatTrinkets: Set<number> | null
}

export const cardData: CardData = { idMap: null, baseStats: null, tribes: null, combatTrinkets: null }
export function dbfIdOf(cardId: string): number | undefined {return dbfIdIn(cardData.idMap, cardId)}

const LOBBY_TRIBE_COUNT = 5
const AMALGAM_TRIBE = '26'

// A lobby tribek az 5 leggyakoribb faallback a memory readhez
export function computeLobbyTribes(offerCounts: Map<string, number>): string[] {
    if (!cardData.tribes) {return []}
    const perTribe = new Map<string, number>()
    for (const [cardId, count] of offerCounts) {
        const dbf = dbfIdOf(cardId)
        const tribes = dbf !== undefined ? cardData.tribes.get(dbf) : undefined
        if (!tribes) {continue}
        for (const tribe of tribes) {
            if (tribe === AMALGAM_TRIBE) {continue}
            perTribe.set(tribe, (perTribe.get(tribe) ?? 0) + count)
        }
    }
    return [...perTribe.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, LOBBY_TRIBE_COUNT)
        .map(([t]) => t)
}

export function loadCardData(onIdMapLoaded: () => void): void {
    fetchBgCards().then(r => {
        if (r.error) {
            console.error('[CardFetcher] hiba (a UI cache-ből / üresen fut):', r.error)
        }
        const minions = r.cards.filter(c => !c.isSpell)
        cardData.baseStats = new Map(minions.map(c => [c.id, { attack: c.attack, health: c.health, wildcard: !!c.unmodeledCombat }]))
        cardData.tribes = new Map(minions.map(c => [c.id, c.tribes]))
        cardData.combatTrinkets = new Set(r.combatTrinkets ?? [])
    })
    getCardIdMap().then(map => {
        cardData.idMap = map
        onIdMapLoaded()
    })
}
