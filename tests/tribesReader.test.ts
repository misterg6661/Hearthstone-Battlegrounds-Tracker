import { describe, it, expect, vi } from 'vitest'
import { parseHelperOutput, parseRatingOutput } from '../src/main/tribesReader'

vi.mock('electron', () => ({app: { isPackaged: false, getAppPath: () => '/repo' },}))

describe('parseHelperOutput', () => {
    it('kiolvassa 5 tribeot jól', () => {
        const out = JSON.stringify({ ok: true, tribes: ['24', '18', '17', '14', '43'] })
        expect(parseHelperOutput(out).tribes).toEqual(['24', '18', '17', '14', '43'])
    })

    it('hianyos lista decline ', () => {
        const out = JSON.stringify({ ok: true, tribes: ['24', '18'] })
        const res = parseHelperOutput(out)
        expect(res.tribes).toBeNull()
        expect(res.error).toContain('unexpected_count')
    })

    it('ha nem JSON a kimenet akk hiba', () => {
        expect(parseHelperOutput('szemét').tribes).toBeNull()
        expect(parseHelperOutput('').error).toBe('bad_output')
    })

    it('NSlog nem zavar be', () => {
        const out = 'valami zaj\n' + JSON.stringify({ ok: true, tribes: ['11', '14', '15', '17', '20'] })
        expect(parseHelperOutput(out).tribes).toEqual(['11', '14', '15', '17', '20'])
    })
})

describe('parseRatingOutput', () => {
    it('rating kiolvasas', () => {expect(parseRatingOutput(JSON.stringify({ ok: true, rating: 4432 })).rating).toBe(4432)})
})
