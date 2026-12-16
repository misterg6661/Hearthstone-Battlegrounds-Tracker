import fs from 'fs'
import path from 'path'
import { app } from 'electron'
import type { HsjsonCard } from './cardFetcher'

export interface CardIdEntry {
    dbfId: number
    name: string
    attack?: number
    health?: number
    keywords?: string[]
}

export type CardIdMap = Record<string, CardIdEntry>
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000
const CACHE_VERSION = 3
const COMBAT_KEYWORDS = new Set(['DIVINE_SHIELD', 'TAUNT', 'WINDFURY', 'MEGA_WINDFURY', 'POISONOUS', 'VENOMOUS'])


function cacheFile(): string {return path.join(app.getPath('userData'), 'card-id-map.json')}

let inFlight: Promise<CardIdMap> | null = null

export function getCardIdMap(): Promise<CardIdMap> {
    if (!inFlight) {
        inFlight = load()
    }
    return inFlight
}

async function load(): Promise<CardIdMap> {
    try {
        if (fs.existsSync(cacheFile())) {
            const cached = JSON.parse(fs.readFileSync(cacheFile(), 'utf8'))
            if (cached.version === CACHE_VERSION && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
                return cached.map
            }
        }
    } catch { /* sérült cache -> újratöltés */ }

    try {
        const res = await fetch('https://api.hearthstonejson.com/v1/latest/enUS/cards.json')
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`)
        }
        const cards = await res.json() as HsjsonCard[]
        const map: CardIdMap = {}
        for (const c of cards) {
            if (typeof c.id === 'string' && typeof c.dbfId === 'number' && c.name) {
                const keywords = (c.mechanics ?? []).filter(k => COMBAT_KEYWORDS.has(k))
                map[c.id] = { dbfId: c.dbfId, name: c.name, attack: c.attack, health: c.health, ...(keywords.length > 0 && { keywords }) }
            }
        }
        try {
            fs.writeFileSync(cacheFile(), JSON.stringify({ version: CACHE_VERSION, fetchedAt: Date.now(), map }))
        } catch { /* cache írás  */ }
        return map
    } catch (e) {
        console.warn('[CardNames] hsjson nem elérhető (nevek cardId-ként jelennek meg):', e)
        try {
            if (fs.existsSync(cacheFile())) {
                return JSON.parse(fs.readFileSync(cacheFile(), 'utf8')).map
            }
        } catch { /* nincs mit tenni */ }
        inFlight = null // következő hívás újra próbálkozhat
        return {}
    }
}
