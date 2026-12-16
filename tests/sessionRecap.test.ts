// A session recap összegzése: session-határ, kezdő/mostani rating, utolsó 5 meccs.
import { describe, it, expect, vi } from 'vitest'
import type { GameRecord } from '../shared/types'
import { buildRecap, currentSession } from '../src/main/sessionRecap'
import { parseRatingOutput } from '../src/main/tribesReader'

vi.mock('electron', () => ({
    app: { isPackaged: false, getAppPath: () => '/repo', getPath: () => '/tmp' },
    ipcMain: { on: () => {}, handle: () => {} },
    screen: {},
}))

const H = 60 * 60 * 1000
const T0 = Date.parse('2026-10-15T18:00:00Z')

function game(hoursAfterT0: number, before: number | null, after: number | null, placement = 4): GameRecord {
    return {
        endedAt: new Date(T0 + hoursAfterT0 * H).toISOString(),
        heroCardId: 'BG20_HERO_100', heroName: 'Hero', placement,
        ratingBefore: before, ratingAfter: after, board: [],
    }
}

describe('currentSession', () => {
    it('3 óránál nagyobb szünet új sessiont kezd', () => {
        const all = [game(0, 4000, 4050), game(5, 4050, 4020), game(5.5, 4020, 4100)]
        expect(currentSession(all, T0 + 6 * H)).toHaveLength(2)
    })

    it('ha az utolsó meccs is régi, a session üres', () => {expect(currentSession([game(0, 4000, 4050)], T0 + 10 * H)).toHaveLength(0)})
})

describe('buildRecap', () => {
    it('kezdő = az első meccs előtti, mostani = az élő rating; a legújabb meccs elöl, max 5', () => {
        const all = Array.from({ length: 7 }, (_, i) => game(i * 0.5, 4000 + i * 10, 4010 + i * 10, i + 1))
        const r = buildRecap(all, 4070, T0 + 4 * H)
        expect(r.startRating).toBe(4000)
        expect(r.currentRating).toBe(4070)
        expect(r.totalGames).toBe(7)
        expect(r.games.map(g => g.placement)).toEqual([7, 6, 5, 4, 3])
    })

    it('meccs nélkül az élő rating a kezdő érték is', () => {
        const r = buildRecap([], 4075, T0)
        expect(r).toEqual({ startRating: 4075, currentRating: 4075, games: [], totalGames: 0 })
    })
})

describe('parseRatingOutput', () => {
    it('kiolvassa a ratinget', () => {expect(parseRatingOutput('{"ok":true,"duosRating":685,"rating":4075}').rating).toBe(4075)})

    it('hiba esetén null az okkal', () => {
        const r = parseRatingOutput('{"ok":false,"error":"no_rating"}', new Error('exit 1'))
        expect(r).toEqual({ rating: null, error: 'no_rating' })
    })
})
