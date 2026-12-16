import { describe, it, expect, afterAll } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { findCurrentGameOffset, splitLogLines } from '../src/main/logparser/filewatcher'

// A menet közbeni start > parser >utolso CREATE_GAME-tol kell olvasnia.
const GS = 'D 12:00:00.0000000 GameState.DebugPrintPower() - '
const tmpFiles: string[] = []

function writeTmp(content: string): string {
    const p = path.join(os.tmpdir(), `bgtracker-test-${Math.random().toString(36).slice(2)}.log`)
    fs.writeFileSync(p, content)
    tmpFiles.push(p)
    return p
}

afterAll(() => { for (const p of tmpFiles) { try { fs.unlinkSync(p) } catch { /* */ } } })

describe('findCurrentGameOffset', () => {
    it('az utolsó CREATE_GAME sor elejére áll', () => {
        const before = `${GS}TAG_CHANGE Entity=GameEntity tag=TURN value=1 \n`
        const game1 = `${GS}CREATE_GAME\n${GS}valami\n`
        const game2 = `${GS}CREATE_GAME\n${GS}masik\n`
        const p = writeTmp(before + game1 + game2)

        const offset = findCurrentGameOffset(p)
        const rest = fs.readFileSync(p, 'utf8').slice(offset)
        expect(rest.startsWith(`${GS}CREATE_GAME`)).toBe(true)
        expect(rest).toContain('masik')
        expect(rest).not.toContain('valami')
    })

    it('CREATE_GAME nelkuli fajlnal a vegere zsal', () => {
        const content = `${GS}TAG_CHANGE Entity=GameEntity tag=TURN value=1 \n`
        const p = writeTmp(content)
        expect(findCurrentGameOffset(p)).toBe(Buffer.byteLength(content))
    })

    it('nagy fájlban is megtalálja játék elejet', () => {
        const filler = `${GS}toltelek sor\n`.repeat(400_000)   // ~14 MB
        const content = `${GS}regi jatek\n${GS}CREATE_GAME\n` + filler
        const p = writeTmp(content)
        const offset = findCurrentGameOffset(p)
        const rest = fs.readFileSync(p, 'utf8').slice(offset)
        expect(rest.startsWith(`${GS}CREATE_GAME`)).toBe(true)
    })
})

// A Windows hs: CRLF sorvég, macOS-en LF sorvég,
describe('splitLogLines', () => {
    it('CRLF és LF sorvégnél ugyanazokat a sorokat adja, sorvégi CR nélkül', () => {
        const lines = [`${GS}TAG_CHANGE Entity=GameEntity tag=STEP value=MAIN_COMBAT`, `${GS}masik`]
        expect(splitLogLines(lines.join('\r\n') + '\r\n')).toEqual([...lines, ''])
        expect(splitLogLines(lines.join('\n') + '\n')).toEqual([...lines, ''])
    })
})
