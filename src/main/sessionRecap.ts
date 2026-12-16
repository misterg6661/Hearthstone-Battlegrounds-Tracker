import { app } from 'electron'  //ses recap
import fs from 'fs'
import path from 'path'
import { readBgRating, isSupported as memorySupported } from './tribesReader'
import { isHearthstoneRunning, lastSceneMode } from './platform'
import { send } from './ipc'
import { scheduleSync } from './dbSync'
import type { GameRecord, SessionRecap } from '../../shared/types'

// ekkora szünet után új session kezdődik
const SESSION_GAP_MS = 3 * 60 * 60 * 1000
const RECAP_GAMES = 5
const RATING_POLL_MS = 3000
const RATING_WAIT_MS = 90000
const SCENE_POLL_MS = 2000
const HS_RUNNING_POLL_MS = 10000

const gamesFile = () => path.join(app.getPath('userData'), 'games.jsonl')

let games: GameRecord[] = []
// az utolsó sikeresen kiolvasott rating (élő)
let liveRating: number | null = null
// a futó meccs előtti rating
let ratingBeforeGame: number | null = null
let pendingGame: Omit<GameRecord, 'ratingAfter'> | null = null

function loadGames(): GameRecord[] {
    try {
        return fs.readFileSync(gamesFile(), 'utf8').split('\n').filter(Boolean)
            .flatMap(l => { try { return [JSON.parse(l) as GameRecord] } catch { return [] } })
    } catch {
        return []
    }
}

export function currentSession(all: GameRecord[], now: number): GameRecord[] {
    const out: GameRecord[] = []
    let later = now
    for (let i = all.length - 1; i >= 0; i--) {
        const t = Date.parse(all[i].endedAt)
        if (later - t > SESSION_GAP_MS) {
            break
        }
        out.unshift(all[i])
        later = t
    }
    return out
}

export function buildRecap(all: GameRecord[], live: number | null, now: number): SessionRecap {
    const session = currentSession(all, now)
    const first = session.find(g => g.ratingBefore !== null)
    const lastKnown = [...session].reverse().find(g => g.ratingAfter !== null)?.ratingAfter ?? null
    return {
        startRating: first?.ratingBefore ?? live,
        currentRating: live ?? lastKnown,
        games: session.slice(-RECAP_GAMES).reverse(),
        totalGames: session.length,
    }
}

function publish(): void {send('session-recap', buildRecap(games, liveRating, Date.now()))}

async function refreshRating(): Promise<number | null> {
    if (!memorySupported()) {
        return null
    }
    const res = await readBgRating()
    if (res.rating !== null) {
        liveRating = res.rating
    }
    return res.rating
}

export function gameStarted(): void {
    ratingBeforeGame = liveRating
    void refreshRating().then(r => {
        if (r !== null) {
            ratingBeforeGame = r
        }})
}

//rating frrisites, menet kozbe meccs eleji rating
export function gameEnded(game: Omit<GameRecord, 'ratingBefore' | 'ratingAfter' | 'endedAt'>): void {
    const before = ratingBeforeGame ?? liveRating
    pendingGame = { ...game, endedAt: new Date().toISOString(), ratingBefore: before }
    const startedAt = Date.now()
    const poll = async () => {
        if (!pendingGame) {
            return
        }
        const r = await refreshRating()
        const changed = r !== null && before !== null && r !== before
        if (changed || Date.now() - startedAt >= RATING_WAIT_MS || !memorySupported()) {
            finishGame(r ?? liveRating)
        } else {
            setTimeout(poll, RATING_POLL_MS)
        }
    }
    void poll()
}

function finishGame(ratingAfter: number | null): void {
    if (!pendingGame) {
        return
    }
    const record: GameRecord = { ...pendingGame, ratingAfter }
    pendingGame = null
    ratingBeforeGame = null
    games.push(record)
    try {
        fs.appendFileSync(gamesFile(), JSON.stringify(record) + '\n')
    } catch { /**/ }
    publish()
    scheduleSync()
}


export function startSessionRecap(getLogPath: () => string | null): void {
    games = loadGames()
    let lastScene: string | null = null
    let hsRunning: boolean | null = null
    let lastHsCheck = 0
    const tick = () => {
        const now = Date.now()
        if (now - lastHsCheck >= HS_RUNNING_POLL_MS) {
            lastHsCheck = now
            hsRunning = isHearthstoneRunning()
            // induláskor / a HS elindulása után a rating, hogy legyen session-kezdő érték
            if (hsRunning && liveRating === null) {
                void refreshRating().then(r => { if (r !== null) publish() })
            }
        }
        const logPath = getLogPath()
        const scene = hsRunning === false || !logPath ? null : lastSceneMode(logPath)
        if (scene !== lastScene) {
            lastScene = scene
            // a lobbyba visszaérve friss rating
            if (scene === 'BACON') {
                void refreshRating().then(() => publish())
            }
            send('scene-mode', scene)
        }
    }
    tick()
    setInterval(tick, SCENE_POLL_MS)
    publish()
}
