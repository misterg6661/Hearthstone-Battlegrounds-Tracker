// A Supabase-feltöltés
import { describe, it, expect, vi } from 'vitest'
import type { GameRecord } from '../shared/types'
import { legacyGameId, combatsFor, buildPayload, logGameIdentity } from '../src/main/dbSync'


vi.mock('electron', () => ({
    app: { isPackaged: false, getAppPath: () => '/repo', getPath: () => '/tmp' },
}))

type Row = Parameters<typeof combatsFor>[2][number]

const game = (endedAt: string, extra: Partial<GameRecord> = {}): GameRecord => ({
    endedAt, heroCardId: 'TB_BaconShop_HERO_62_SKIN_F', heroName: 'Faerie Maiev', placement: 3,
    ratingBefore: 4000, ratingAfter: 4050, board: [], ...extra,
})
const row = (ts: string, turn: number, extra: Partial<Row> = {}): Row => ({
    ts, turn, predicted: 'win', actual: 'win', winChance: 90, drawChance: 5, lossChance: 5, ...extra,
})

describe('dbSync', () => {
    it('a régi meccs azonosítója stabil, UUID formátumú, és meccsenként más', () => {
        const a = legacyGameId(game('2026-10-15T20:01:20.532Z'))
        expect(a).toBe(legacyGameId(game('2026-10-15T20:01:20.532Z')))
        expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
        expect(a).not.toBe(legacyGameId(game('2026-10-15T20:28:55.948Z')))
    })

    it('új meccs: a harcok a gameId alapján', () => {
        const g = game('2026-10-22T19:51:01Z', { gameId: 'g2' })
        const rows = [row('2026-10-22T19:20:00Z', 1, { gameId: 'g1' }), row('2026-10-22T19:40:00Z', 1, { gameId: 'g2' })]
        expect(combatsFor(g, null, rows).map(r => r.ts)).toEqual(['2026-10-22T19:40:00Z'])
    })

    it('régi meccs: időablak az előző meccs végétől, a meccs vége után még 1 percig', () => {
        const g = game('2026-10-15T20:28:55Z')
        const rows = [
            row('2026-10-15T20:00:00Z', 9),   // az előző meccsé
            row('2026-10-15T20:05:00Z', 1),
            row('2026-10-15T20:28:57Z', 2),   // az utolsó harc sora a meccs lezárása után íródik
            row('2026-10-15T21:00:00Z', 1),   // a következő meccsé
        ]
        expect(combatsFor(g, Date.parse('2026-10-15T20:01:20Z'), rows).map(r => r.turn)).toEqual([1, 2])
    })

    it('régi meccs: ha a körszám visszaugrik, csak az utolsó sorozat tartozik ide', () => {
        const g = game('2026-10-15T20:28:55Z')
        const rows = [row('2026-10-15T19:00:00Z', 1), row('2026-10-15T19:10:00Z', 2), row('2026-10-15T20:05:00Z', 1)]
        expect(combatsFor(g, null, rows).map(r => r.ts)).toEqual(['2026-10-15T20:05:00Z'])
    })

    it('payload: a jóváhagyott oszlopnevek, alap hős, hiányzó mezők null-ként', () => {
        const g = game('2026-10-22T19:51:01Z', {
            gameId: 'g1', lobbyTribes: ['Mechs'], gameBuild: '254477', combatCount: 11,
            heroOffers: [{ heroCardId: 'BG24_HERO_100', picked: true, locked: false }],
            shopOffers: [{ turn: 1, cardId: 'BG26_817', cardType: 'minion', tavernTier: 1, golden: false, bought: true }],
        })
        const p = buildPayload(g, [row('2026-10-22T19:40:00Z', 1, { gameId: 'g1', input: { x: 1 } })], 'client-1')
        expect(p).toMatchObject({
            id: 'g1', client_id: 'client-1', started_at: null, hero_card_id: 'TB_BaconShop_HERO_62',
            hero_name: 'Faerie Maiev', lobby_tribes: ['Mechs'], combat_count: 11, game_build: '254477',
            hero_offers: [{ hero_card_id: 'BG24_HERO_100', picked: true, locked: false }],
            shop_offers: [{ turn: 1, card_id: 'BG26_817', card_type: 'minion', tavern_tier: 1, golden: false, bought: true }],
        })
        expect(p.combats[0]).toMatchObject({
            combat_number: 1, opponent_hero_card_id: null, predicted_outcome: 'win', actual_outcome: 'win',
            win_chance: 90, min_damage_dealt: null, damage_measured: false, sim_input: { x: 1 },
        })
    })
})

describe('logGameIdentity', () => {
    const LOG = '/Applications/Hearthstone/Logs/Hearthstone_2026_10_23_11_39_51/Power.log'

    it('ugyanaz a log + idő ugyanazt az azonosítót adja (újraindítás után is)', () => {
        const a = logGameIdentity(LOG, '11:43:39.2469640', 'client-1')
        const b = logGameIdentity(LOG, '11:43:39.2469640', 'client-1')
        expect(a).not.toBeNull()
        expect(a!.gameId).toBe(b!.gameId)
        expect(a!.gameId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
        expect(a!.startedAt).toBe(new Date(2026, 9, 23, 11, 43, 39, 246).toISOString())
    })

    it('más meccs vagy más kliens más azonosítót kap', () => {
        const a = logGameIdentity(LOG, '11:43:39.2469640', 'client-1')!.gameId
        expect(logGameIdentity(LOG, '12:15:02.1000000', 'client-1')!.gameId).not.toBe(a)
        expect(logGameIdentity(LOG, '11:43:39.2469640', 'client-2')!.gameId).not.toBe(a)
    })

    it('éjfél utáni meccs a következő napra esik', () => {
        const r = logGameIdentity('C:\\HS\\Logs\\Hearthstone_2026_10_23_23_50_00\\Power.log', '00:10:05.5', 'c')
        expect(r!.startedAt).toBe(new Date(2026, 9, 24, 0, 10, 5, 500).toISOString())
    })

    it('mappanév vagy idő nélkül nincs azonosító', () => {
        expect(logGameIdentity('/tmp/Power.log', '11:43:39.2', 'c')).toBeNull()
        expect(logGameIdentity(LOG, undefined, 'c')).toBeNull()
    })
})
