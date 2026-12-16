import { describe, it, expect } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { appendNewBytes, archiveNameFor } from '../src/main/logArchiver'

describe('logArchiver', () => {const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bg-archive-'))

    it('csak az új bájtokat fűzi hozzá', () => {
        const dir = tmp(), src = path.join(dir, 'Power.log'), dest = path.join(dir, 'copy.log')
        fs.writeFileSync(src, 'első sor\n')
        let offset = appendNewBytes(src, dest, 0)
        fs.appendFileSync(src, 'második sor\n')
        offset = appendNewBytes(src, dest, offset)
        expect(fs.readFileSync(dest, 'utf8')).toBe('első sor\nmásodik sor\n')
        expect(offset).toBe(fs.statSync(src).size)
    })

    it('a kiürült forrás nem írja felül a mentést', () => {
        const dir = tmp(), src = path.join(dir, 'Power.log'), dest = path.join(dir, 'copy.log')
        fs.writeFileSync(src, 'a teljes meccs\n')
        const offset = appendNewBytes(src, dest, 0)
        fs.writeFileSync(src, '')   // a HS a meccs után kiüríti
        expect(appendNewBytes(src, dest, offset)).toBe(offset)
        expect(fs.readFileSync(dest, 'utf8')).toBe('a teljes meccs\n')
    })

    it('hiányzó forrásnál nem dob', () => {
        const dir = tmp()
        expect(appendNewBytes(path.join(dir, 'nincs.log'), path.join(dir, 'copy.log'), 0)).toBe(0)
    })

    it('a mentés neve a HS log-mappából jön', () => {
        expect(archiveNameFor('/Applications/Hearthstone/Logs/Hearthstone_2026_10_12_21_59_03/Power.log')).toBe('Hearthstone_2026_10_12_21_59_03-Power.log')
    })
})
