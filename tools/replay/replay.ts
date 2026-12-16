/* Visszajátszó mérés
"npm run replay" a repóban lévő adatkészletből (harcok.json.gz): bárhol futtatható, Power.log és kártya-cache nélkül, és ugyanazokat a számokat adja mint amik a dolgozatban említve vannak
*/
import { it } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import zlib from 'zlib'
import { performance } from 'perf_hooks'
import { EntityTracker, type CombatSnapshot, type TrackerEvent } from '../../src/main/logparser/entityTracker'
import { parseLine } from '../../src/main/logparser/lineParser'
import { runSimulation } from '../../src/main/simulator/index'
import { buildSimulationInput, type EnrichmentData } from '../../src/main/simulationInput'
import type { CardIdMap } from '../../src/main/cards/cardNames'
import type { SimulationInput } from '../../shared/types'

const CHUNK_LINES = 3000          // az élő parser kb. ennyi sort dolgoz fel egy 500 ms-os olvasásban
const DEFAULT_HOLDOUT_SINCE = '2026_11_18'
const DATASET = path.join(__dirname, 'harcok.json.gz')
type Outcome = 'win' | 'loss' | 'draw'

// egy harc: a szimulátor bemenete (már dúsítva) és a log szerinti tényleges kimenet
interface Combat {
    log: string
    turn: number
    actual: Outcome
    dealt: number
    taken: number
    input: SimulationInput
}

interface Row {
    log: string
    turn: number
    actual: Outcome
    ms: number
    dealt: number
    taken: number
    win: number
    loss: number
    minDealt: number
    maxDealt: number
    minTaken: number
    maxTaken: number
}

function userDataDir(): string {
    if (process.env.BG_USERDATA) {
        return process.env.BG_USERDATA
    }
    if (process.platform === 'win32') {
        return path.join(process.env.APPDATA ?? os.homedir(), 'bg-tracker')
    }
    if (process.platform === 'darwin') {
        return path.join(os.homedir(), 'Library', 'Application Support', 'bg-tracker')
    }
    return path.join(os.homedir(), '.config', 'bg-tracker')
}

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T
}

// azonos nevű mentésből csak az első számít
function findLogs(replayDir: string): string[] {
    const found: string[] = []
    for (const entry of fs.readdirSync(replayDir, { withFileTypes: true })) {
        const full = path.join(replayDir, entry.name)
        if (entry.isFile() && entry.name.endsWith('.log')) {
            found.push(full)
        }
        else if (entry.isDirectory() && entry.name !== 'node_modules') {
            for (const sub of fs.readdirSync(full, { withFileTypes: true })) {
                if (sub.isFile() && sub.name.endsWith('.log')) {
                    found.push(path.join(full, sub.name))
                }
            }
        }
    }
    const seen = new Set<string>()
    return found.sort()
        .filter(f => fs.statSync(f).size > 0)
        .filter(f => !seen.has(path.basename(f)) && !!seen.add(path.basename(f)))
        .filter(f => !process.env.ONLY || f.includes(process.env.ONLY))
}

function loadEnrichment(ud: string): EnrichmentData {
    const cache = readJson<{ cards: { id: number; isSpell?: boolean; unmodeledCombat?: boolean }[]; combatTrinkets?: number[] }>(path.join(ud, 'bg-cards-cache.json'))
    return {
        idMap: readJson<{ map: CardIdMap }>(path.join(ud, 'card-id-map.json')).map,
        baseStats: new Map(cache.cards.filter(c => !c.isSpell).map(c => [c.id, { wildcard: !!c.unmodeledCombat }])),
        combatTrinkets: new Set(cache.combatTrinkets ?? []),
    }
}

function collectCombats(file: string, battleTag: string, data: EnrichmentData): Combat[] {
    const combats: Combat[] = []
    const tracker = new EntityTracker(battleTag)
    let snap: CombatSnapshot | null = null
    let tagResult: Outcome | null = null

    const closeCombat = (dealt: number, taken: number, final: boolean) => {
        if (!snap) {return}
        const s = snap
        snap = null
        combats.push({
            log: path.basename(file), turn: s.turn, actual: tagResult ?? (final ? 'loss' : 'draw'), dealt, taken,
            input: JSON.parse(JSON.stringify(buildSimulationInput(s, data))) as SimulationInput,
        })
        tracker.commitPendingOpponent()
    }
    const handle = (events: TrackerEvent[]) => {
        for (const ev of events) {
            if (ev.type === 'COMBAT_SNAPSHOT') {
                snap = ev.snapshot
                tagResult = null
                tracker.commitPendingOpponent()
            } else if (ev.type === 'COMBAT_LOG_END') {
                closeCombat(ev.damageDealt, ev.damageTaken, false)
            }
        }
    }

    const lines = fs.readFileSync(file, 'utf8').split('\n')
    for (let i = 0; i < lines.length; i++) {
        const parsed = parseLine(lines[i], battleTag)
        // a meccs utolsó harcát nem COMBAT_LOG_END, hanem a meccs vége zárja
        if (parsed?.type === 'GAME_OVER') {
            closeCombat(0, 0, true)
        }
        if (parsed?.type === 'COMBAT_WIN') {
            tagResult = 'win'
        }
        else if (parsed?.type === 'COMBAT_LOSS') {
            tagResult = 'loss'
        }
        handle(tracker.processLine(lines[i]))
        if (i % CHUNK_LINES === CHUNK_LINES - 1) {
            handle(tracker.onChunkEnd())
        }
    }
    handle(tracker.onChunkEnd())
    return combats
}

// rögzített seeddel (1): azonos bemenetre bitre azonos eredmény
function simulateAll(combats: Combat[]): Row[] {
    return combats.map(c => {
        const t0 = performance.now()
        const r = runSimulation({ ...c.input, seed: 1 })
        const ms = performance.now() - t0
        return {
            log: c.log, turn: c.turn, actual: c.actual, ms, dealt: c.dealt, taken: c.taken,
            win: r.winChance, loss: r.lossChance,
            minDealt: r.minDamageDealt, maxDealt: r.maxDamageDealt, minTaken: r.minDamageTaken, maxTaken: r.maxDamageTaken,
        }
    })
}

function reportAll(rows: Row[]): void {
    const since = process.env.HOLDOUT_SINCE ?? DEFAULT_HOLDOUT_SINCE
    const dateOf = (name: string) => /(\d{4}_\d{2}_\d{2})/.exec(name)?.[1]
    report('összes napló', rows)
    report(`${since} óta keletkezett naplók`, rows.filter(r => (dateOf(r.log) ?? '') >= since))
}

const onlyFilter = (c: Combat) => !process.env.ONLY || c.log.includes(process.env.ONLY)

const pct = (a: number, b: number) => b > 0 ? `${a}/${b} = ${(100 * a / b).toFixed(1)}%` : '-'
const predicted = (r: Row): Outcome => r.win >= r.loss ? 'win' : 'loss'

function report(title: string, rows: Row[]): void {
    if (rows.length === 0) return
    const nd = rows.filter(r => r.actual !== 'draw')
    const hits = nd.filter(r => predicted(r) === r.actual).length
    const brier = nd.reduce((a, r) => a + (r.win / 100 - (r.actual === 'win' ? 1 : 0)) ** 2, 0) / nd.length
    const base = nd.filter(r => r.actual === 'win').length / nd.length
    const naive = nd.reduce((a, r) => a + (base - (r.actual === 'win' ? 1 : 0)) ** 2, 0) / nd.length
    const confidentWrong = nd.filter(r => (r.actual === 'win' ? r.loss : r.win) >= 95)
    const high = rows.filter(r => r.win >= 90)
    const low = rows.filter(r => r.win < 10)
    const damaged = rows.filter(r => r.dealt > 0 || r.taken > 0)
    const inRange = damaged.filter(r => (r.dealt > 0 && r.minDealt <= r.dealt && r.dealt <= r.maxDealt) || (r.taken > 0 && r.minTaken <= r.taken && r.taken <= r.maxTaken))
    const byTurn = (lo: number, hi: number) => {
        const xs = nd.filter(r => r.turn >= lo && r.turn <= hi)
        return pct(xs.filter(r => predicted(r) === r.actual).length, xs.length)
    }
    const ms = rows.map(r => r.ms).sort((a, b) => a - b)

    console.log(`\n=== ${title}`)
    console.log(`naplók: ${new Set(rows.map(r => r.log)).size}, harcok: ${rows.length} (döntetlen: ${rows.length - nd.length})`)
    console.log(`találati arány döntetlen nélkül: ${pct(hits, nd.length)}`)
    console.log(`Brier: ${brier.toFixed(3)}  naiv (győzelmi arány ${(100 * base).toFixed(0)}%): ${naive.toFixed(3)}`)
    console.log(`legalább 95%-os, de téves jóslat: ${confidentWrong.length}`)
    for (const r of confidentWrong) {
        console.log(`   ${r.log} ${r.turn}. harc: ${r.actual}, W${r.win} L${r.loss}`)
    }
    console.log(`>= 90% győzelmi esély: ${high.length} harc, ebből nyert ${high.filter(r => r.actual === 'win').length}`)
    console.log(`< 10% győzelmi esély: ${low.length} harc, ebből nyert ${low.filter(r => r.actual === 'win').length}`)
    console.log(`sebzés a jósolt tartományban: ${pct(inRange.length, damaged.length)}`)
    console.log(`körök szerint: 1-5. ${byTurn(1, 5)} | 6-10. ${byTurn(6, 10)} | 11+. ${byTurn(11, 99)}`)
    console.log(`futási idő: medián ${(ms[Math.floor(ms.length / 2)] / 1000).toFixed(3)} s, max ${(ms[ms.length - 1] / 1000).toFixed(3)} s`)
}

it('dataset', () => {
    const combats = (JSON.parse(zlib.gunzipSync(fs.readFileSync(DATASET)).toString('utf8')) as Combat[]).filter(onlyFilter)
    reportAll(simulateAll(combats))
}, 3_600_000)

it('logs', () => {
    const ud = userDataDir()
    const replayDir = path.join(ud, 'replay')
    const battleTag = readJson<{ battleTag: string }>(path.join(ud, 'config.json')).battleTag
    const data = loadEnrichment(ud)

    const combats: Combat[] = []
    for (const log of findLogs(replayDir)) {
        const c = collectCombats(log, battleTag, data)
        console.log(`${path.basename(log)}: ${c.length} harc`)
        combats.push(...c)
    }
    // szűrt futás nem írja felül a teljes adatkészletet
    if (!process.env.ONLY) {
        fs.writeFileSync(DATASET, zlib.gzipSync(JSON.stringify(combats), { level: 9 }))
    }
    const rows = simulateAll(combats)
    fs.writeFileSync(path.join(replayDir, 'replay-eredmeny.json'), JSON.stringify(rows))
    reportAll(rows)
}, 3_600_000)
