import { describe, it, expect } from 'vitest'
import { parseLine } from '../src/main/logparser/lineParser'

//valodi power.logbol
const BTAG = 'teszt#1234'

describe('parseLine', () => {
    it('TURN páros -> combat turn', () => {
        const line = 'D 14:04:18.5521650 GameState.DebugPrintPower() -     TAG_CHANGE Entity=GameEntity tag=TURN value=2 '
        expect(parseLine(line, BTAG)).toEqual({ type: 'COMBAT_TURN_START', turnNumber: 1 })
    })

    it('TURN páratlan -> shop turn', () => {
        const line = 'D 14:04:30.0000000 GameState.DebugPrintPower() - TAG_CHANGE Entity=GameEntity tag=TURN value=3 '
        expect(parseLine(line, BTAG)).toEqual({ type: 'SHOP_TURN_START', turnNumber: 2 })
    })

    it('BACON_WON_LAST_COMBAT -> win', () => {
        const line = `D 14:04:40.0 GameState.DebugPrintPower() - TAG_CHANGE Entity=${BTAG} tag=BACON_WON_LAST_COMBAT value=1 `
        expect(parseLine(line, BTAG)).toEqual({ type: 'COMBAT_WIN' })
    })

    it('kapott sebzés -> loss', () => {
        const line = `D 14:04:40.0 GameState.DebugPrintPower() - TAG_CHANGE Entity=${BTAG} tag=DAMAGE_DEALT_TO_HERO_LAST_TURN value=7 `
        expect(parseLine(line, BTAG)).toEqual({ type: 'COMBAT_LOSS', damage: 7 })
    })

    it('más játékos tagjei nem érdekelnek', () => {
        const line = 'D 14:04:40.0 GameState.DebugPrintPower() - TAG_CHANGE Entity=Valaki#1111 tag=BACON_WON_LAST_COMBAT value=1 '
        expect(parseLine(line, BTAG)).toBeNull()
    })

    it('PLAYSTATE LOST -> game over', () => {
        const line = `D 14:30:00.0 GameState.DebugPrintPower() - TAG_CHANGE Entity=${BTAG} tag=PLAYSTATE value=LOST `
        expect(parseLine(line, BTAG)).toEqual({ type: 'GAME_OVER' })
    })

    it('nem GameState sor -> null', () => {
        const line = 'D 14:04:18.8 PowerTaskList.DebugPrintPower() - TAG_CHANGE Entity=GameEntity tag=TURN value=2 '
        expect(parseLine(line, BTAG)).toBeNull()
    })

    it('szar soron nem dob kivételt', () => {
        expect(parseLine('', BTAG)).toBeNull()
        expect(parseLine('valami random szöveg', BTAG)).toBeNull()
    })
})
