import { describe, it, expect, vi } from 'vitest'
import { mapHsjsonSupplement } from '../src/main/cards/cardFetcher'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }))
const zoatroid = {
    id: 'BG36_098', dbfId: 131694, name: 'Zoatroid', type: 'MINION', attack: 3, health: 2,
    techLevel: 1, isBattlegroundsPoolMinion: true, races: ['ABERRATION'],
    text: 'When you sell this, get a 0/2 Tentacle with <b>Taunt</b>.',
}
const zoatroidGolden = { ...zoatroid, id: 'BG36_098_G', dbfId: 131695, isBattlegroundsPoolMinion: undefined }
const corruptedCoin = {
    id: 'BG36_303', dbfId: 133200, name: 'Corrupted Coin', type: 'BATTLEGROUND_SPELL', techLevel: 5,
    isBattlegroundsPoolSpell: true, text: '[x]Gain 2 Gold.\nIf you discard this,\nincrease your maximum\nGold by 2.',
}

describe('mapHsjsonSupplement', () => {
    it('a Blizzard listából hiányzó pool-minion bekerül, a törzs a Blizzard id-val', () => {
        const { cards, minionArt } = mapHsjsonSupplement([zoatroid], new Set())
        expect(cards).toHaveLength(1)
        expect(cards[0]).toMatchObject({ id: 131694, name: 'Zoatroid', tribes: ['126'], tier: 1, isSpell: false, attack: 3, health: 2 })
        expect(cards[0].imageUrl).toContain('BG36_098')
        expect(minionArt[131694]).toContain('BG36_098')
    })

    it('ami a Blizzard listában már megvan, nem duplikálódik', () => {expect(mapHsjsonSupplement([zoatroid], new Set([131694])).cards).toHaveLength(0)})
    it('a golden (_G) változat nem pool-kártya, kimarad', () => {expect(mapHsjsonSupplement([zoatroidGolden], new Set()).cards).toHaveLength(0)})
    it('a pool-spell törzs nélkül, tiszta szöveggel kerül be', () => {
        const [coin] = mapHsjsonSupplement([corruptedCoin], new Set()).cards
        expect(coin).toMatchObject({ isSpell: true, tribes: [], tier: 5 })
        expect(coin.text).toBe('Gain 2 Gold. If you discard this, increase your maximum Gold by 2.')
    })
})
