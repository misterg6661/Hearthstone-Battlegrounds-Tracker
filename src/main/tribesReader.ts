import { execFile } from 'child_process'
import fs from 'fs'
import path from 'path'
import { app } from 'electron'
import { isMac, isWindows } from './platform'

// A helper válasza
interface HelperResponse {
    ok: boolean
    tribes?: string[]
    unavailable?: string[]
    battleTag?: string
    rating?: number
    duosRating?: number
    error?: string
}

export interface TribesReadResult {
    tribes: string[] | null
    error?: string
}

//Összes törzs ami elerheto lobbyba
const EXPECTED_TRIBE_COUNT = 5
const HELPER_TIMEOUT_MS = isWindows ? 10000 : 5000
const WINDOWS_HELPER = 'bgtribes.ps1'
let cachedPath: string | null | undefined
// Fejlesztésben a repo-ból, csomagolt appban a resources mappából dzsanáz
function helperPath(): string | null {
    if (cachedPath !== undefined) {
        return cachedPath
    }
    const name = isWindows ? WINDOWS_HELPER : 'bgtribes'
    const candidates = app.isPackaged ? [path.join(process.resourcesPath, name)] : [path.join(app.getAppPath(), 'native', isWindows ? 'windows' : 'macos', name)]
    cachedPath = candidates.find(p => fs.existsSync(p)) ?? null
    return cachedPath
}

// Windowson a HearthMirror hiánya fatal hiba:
let mirrorMissing = false

// macOS: lefordított helper kell hozzá
export function isSupported(): boolean {
    return (isMac || isWindows) && helperPath() !== null && !mirrorMissing
}

// tiszta függvény, hogy unit-tesztelhető legyen
export function parseHelperOutput(stdout: string, spawnError?: Error | null): TribesReadResult {
    let parsed: HelperResponse | null = null
    try {
        const line = stdout.trim().split('\n').pop() ?? ''
        if (line) {
            parsed = JSON.parse(line) as HelperResponse
        }
    } catch { /* nem JSON */ }

    if (!parsed) {
        return {
            tribes: null,
            error: spawnError ? `spawn_failed: ${spawnError.message}` : 'bad_output'
        }
    }
    if (!parsed.ok || !Array.isArray(parsed.tribes)) {
        return {
            tribes: null,
            error: parsed.error ?? 'unknown' }
    }
    if (parsed.tribes.length !== EXPECTED_TRIBE_COUNT) {
        return {
            tribes: null,
            error: `unexpected_count: ${parsed.tribes.length}` }
    }
    return {
        tribes: parsed.tribes
    }
}

// Egyszeri lekérés
export async function readLobbyTribes(): Promise<TribesReadResult> {
    const run = await runHelper(false)
    if ('error' in run) {
        return {
            tribes: null,
            error: run.error
        }
    }
    return parseHelperOutput(run.stdout, run.err)
}

export interface RatingReadResult {
    rating: number | null
    error?: string
}

export function parseRatingOutput(stdout: string, spawnError?: Error | null): RatingReadResult {
    let parsed: HelperResponse | null = null
    try {
        const line = stdout.trim().split('\n').pop() ?? ''
        if (line) {
            parsed = JSON.parse(line) as HelperResponse
        }
    } catch { /* nem JSON */ }
    if (!parsed) {
        return {
            rating: null,
            error: spawnError ? `spawn_failed: ${spawnError.message}` : 'bad_output'
        }
    }
    if (!parsed.ok || typeof parsed.rating !== 'number') {
        return {
            rating: null,
            error: parsed.error ?? 'unknown'
        }
    }
    if (parsed.rating <= 0) {
        return {
            rating: null,
            error: 'no_rating'
        }
    }
    return { rating: parsed.rating }
}

// A saját BG rating (MMR)
export async function readBgRating(): Promise<RatingReadResult> {
    const run = await runHelper(true)
    if ('error' in run) {
        return { rating: null, error: run.error }
    }
    return parseRatingOutput(run.stdout, run.err)
}

type HelperRun = { stdout: string; err: Error | null } | { error: string }
const inFlight = new Map<boolean, Promise<HelperRun>>()

function runHelper(rating: boolean): Promise<HelperRun> {
    const exe = helperPath()
    if (!isMac && !isWindows) {
        return Promise.resolve({ error: 'unsupported_platform' })
    }
    if (!exe) {
        return Promise.resolve({ error: 'helper_missing' })
    }
    const running = inFlight.get(rating)
    if (running) {
        return running
    }

    const [file, args] = isWindows ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', exe, ...(rating ? ['-Rating'] : [])]] : [exe, rating ? ['rating'] : []]
    const p = new Promise<HelperRun>(resolve => {
        execFile(file, args, { timeout: HELPER_TIMEOUT_MS, windowsHide: true }, (err, stdout) => {
            inFlight.delete(rating)
            if (isWindows && stdout.includes('hearthmirror_missing')) {
                mirrorMissing = true
                console.warn('[Tribes] nincs HearthMirror.dll (se csomagolt példány, se HDT): a törzsek a shop-kínálatból töltve')
            }
            resolve({ stdout, err })
        })
    })
    inFlight.set(rating, p)
    return p
}
