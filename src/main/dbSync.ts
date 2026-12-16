import { app } from 'electron'
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { loadConfig, saveConfig } from './config'
import { baseHeroCardId } from './logparser/entityTracker'
import type { GameRecord } from '../../shared/types'

// A publikus (anon) kulcs
const DEFAULT_URL = 'https://nnxqrwjzmorulcffhhhc.supabase.co'
const DEFAULT_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ueHFyd2p6bW9ydWxjZmZoaGhjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI2OTQ4NDgsImV4cCI6MjEwODI3MDg0OH0.k56PpM7OQP9xU7Vlv_Fzf_6QTAaDGp0SKIuPUZPGkHE'
const UPLOAD_DELAY_MS = 15000
const STARTUP_DELAY_MS = 10000
const REQUEST_TIMEOUT_MS = 20000
const LEGACY_LATE_MS = 60 * 1000
const LEGACY_WINDOW_MS = 3 * 60 * 60 * 1000

export interface PredictionRow {
    ts: string
    gameId?: string
    turn: number
    opponentHeroCardId?: string | null
    predicted: string
    actual: string
    winChance: number
    drawChance: number
    lossChance: number
    minDamageDealt?: number
    avgDamageDealt?: number
    maxDamageDealt?: number
    minDamageTaken?: number
    avgDamageTaken?: number
    maxDamageTaken?: number
    actualDamage?: number
    damageMeasured?: boolean
    input?: unknown
}

const userFile = (name: string) => path.join(app.getPath('userData'), name)

function readJsonl<T>(file: string): T[] {
    try {
        return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l) as T] } catch { return [] } })
    } catch {
        return []
    }
}

function uuidV5(name: string): string {
    const h = crypto.createHash('sha1').update(name).digest('hex')
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 0x3) | 0x8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`
}

// A régi meccsek azonosítója same
export function legacyGameId(game: Pick<GameRecord, 'endedAt' | 'heroCardId'>): string {
    return uuidV5(`bg-tracker-legacy:${game.endedAt}:${game.heroCardId}`)
}

export function logGameIdentity(logPath: string, logTime: string | undefined, clientId: string):
    { gameId: string; startedAt: string } | null {
    const dir = logPath.match(/Hearthstone_(\d{4})_(\d{2})_(\d{2})_(\d{2})_(\d{2})_(\d{2})/)
    const t = logTime?.match(/^(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?$/)
    if (!dir || !t) {
        return null
    }
    const [y, mo, d, dh, dm, ds] = dir.slice(1).map(Number)
    const [h, m, s] = t.slice(1, 4).map(Number)
    const ms = Math.floor(Number(`0.${t[4] ?? '0'}`) * 1000)
    const start = new Date(y, mo - 1, d, h, m, s, ms)
    if (h * 3600 + m * 60 + s < dh * 3600 + dm * 60 + ds) {
        start.setDate(start.getDate() + 1)
    }
    if (isNaN(start.getTime())) {
        return null
    }
    const folder = dir[0]
    return { gameId: uuidV5(`bg-tracker-game:${clientId}:${folder}:${logTime}`), startedAt: start.toISOString() }
}

export const gameIdOf = (game: GameRecord) => game.gameId ?? legacyGameId(game)

// Egy meccs harcai
export function combatsFor(game: GameRecord, prevEndedAt: number | null, rows: PredictionRow[]): PredictionRow[] {
    if (game.gameId) {
        return rows.filter(r => r.gameId === game.gameId)
    }
    const ended = Date.parse(game.endedAt)
    const from = Math.max(prevEndedAt !== null ? prevEndedAt + LEGACY_LATE_MS : -Infinity, ended - LEGACY_WINDOW_MS)
    const to = ended + LEGACY_LATE_MS
    let out: PredictionRow[] = []
    for (const r of rows) {
        const t = Date.parse(r.ts)
        if (r.gameId || t <= from || t > to) {
            continue
        }
        if (out.length > 0 && r.turn <= out[out.length - 1].turn) {
            out = []
        }
        out.push(r)
    }
    return out
}

export function buildPayload(game: GameRecord, combats: PredictionRow[], clientId: string) {
    return {
        id: gameIdOf(game),
        client_id: clientId,
        started_at: game.startedAt ?? null,
        ended_at: game.endedAt,
        hero_card_id: baseHeroCardId(game.heroCardId),
        hero_name: game.heroName,
        placement: game.placement,
        rating_before: game.ratingBefore,
        rating_after: game.ratingAfter,
        lobby_tribes: game.lobbyTribes ?? [],
        combat_count: game.combatCount ?? (combats.length > 0 ? Math.max(...combats.map(c => c.turn)) : null),
        final_board: game.board,
        game_build: game.gameBuild ?? null,
        combats: combats.map(r => ({
            combat_number: r.turn,
            opponent_hero_card_id: r.opponentHeroCardId ?? null,
            predicted_outcome: r.predicted,
            actual_outcome: r.actual,
            win_chance: r.winChance,
            draw_chance: r.drawChance,
            loss_chance: r.lossChance,
            min_damage_dealt: r.minDamageDealt ?? null,
            avg_damage_dealt: r.avgDamageDealt ?? null,
            max_damage_dealt: r.maxDamageDealt ?? null,
            min_damage_taken: r.minDamageTaken ?? null,
            avg_damage_taken: r.avgDamageTaken ?? null,
            max_damage_taken: r.maxDamageTaken ?? null,
            actual_damage: r.actualDamage ?? null,
            damage_measured: r.damageMeasured ?? false,
            sim_input: r.input ?? null,
        })),
        hero_offers: (game.heroOffers ?? []).map(h => ({ hero_card_id: h.heroCardId, picked: h.picked, locked: h.locked })),
        shop_offers: (game.shopOffers ?? []).map(s => ({
            turn: s.turn, card_id: s.cardId, card_type: s.cardType,
            tavern_tier: s.tavernTier, golden: s.golden, bought: s.bought,
        })),
    }
}

// telepítésenként egy véletlen azonosító
export function ensureClientId(): string {
    const config = loadConfig()
    if (config.clientId) {
        return config.clientId
    }
    config.clientId = crypto.randomUUID()
    saveConfig(config)
    return config.clientId
}

type SubmitResult = 'ok' | 'retry' | 'rejected'
async function submit(url: string, key: string, payload: unknown): Promise<SubmitResult> {
    try {
        const res = await fetch(`${url}/rest/v1/rpc/submit_game`, {
            method: 'POST',
            headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ game: payload }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        })
        if (res.ok) {
            return 'ok'
        }
        console.error(`[DB] feltöltési hiba (${res.status}):`, (await res.text()).slice(0, 300))
        // 4xx = hibás adat
        return res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429 ? 'rejected' : 'retry'
    } catch (e) {
        console.warn('[DB] az adatbázis nem érhető el:', (e as Error).message)
        return 'retry'
    }
}

function loadUploaded(): Set<string> {
    try {
        return new Set(JSON.parse(fs.readFileSync(userFile('db-sync.json'), 'utf8')).uploaded ?? [])
    } catch {
        return new Set()
    }
}

function saveUploaded(ids: Set<string>): void {
    try {
        fs.writeFileSync(userFile('db-sync.json'), JSON.stringify({ uploaded: [...ids] }))
    } catch { /**/ }
}

let syncing = false
export async function syncPending(): Promise<void> {
    const config = loadConfig()
    if (syncing || config.dbUpload === false) {
        return
    }
    syncing = true
    try {
        const url = config.supabaseUrl ?? DEFAULT_URL
        const key = config.supabaseAnonKey ?? DEFAULT_ANON_KEY
        const games = readJsonl<GameRecord>(userFile('games.jsonl'))
        const rows = readJsonl<PredictionRow>(userFile('predictions.jsonl')).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts))
        const uploaded = loadUploaded()
        const clientId = ensureClientId()
        let prevEnded: number | null = null
        let sent = 0
        for (const game of games) {
            const combats = combatsFor(game, prevEnded, rows)
            prevEnded = Date.parse(game.endedAt)
            const id = gameIdOf(game)
            if (uploaded.has(id)) {
                continue
            }
            const result = await submit(url, key, buildPayload(game, combats, clientId))
            if (result === 'retry') {
                break
            }
            if (result === 'ok') {
                uploaded.add(id)
                saveUploaded(uploaded)
                sent++
            }
        }
        if (sent > 0) {
            console.log(`[DB] ${sent} meccs feltöltve`)
        }
    } finally {
        syncing = false
    }
}

export function scheduleSync(): void {setTimeout(() => void syncPending(), UPLOAD_DELAY_MS)}
export function startDbSync(): void {setTimeout(() => void syncPending(), STARTUP_DELAY_MS)}
