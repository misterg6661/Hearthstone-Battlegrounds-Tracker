import type { BgCard, CardFetchResult, HeroCard } from "../../../shared/types";
import { BG_KEYWORD_IDS, normalizeKeywordName } from "../../../shared/keywords";
import tiers from '../../../shared/tiers.json';
import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import { loadConfig } from '../config';

// A Blizzard API kulcs nincs a forrásban: BLIZZARD_CLIENT_ID / BLIZZARD_CLIENT_SECRET env változóból vagy a userData/config.json-ból jön.
function getCredentials(): { id: string; secret: string } {
    const config = loadConfig()
    const id = process.env.BLIZZARD_CLIENT_ID || config.blizzardClientId
    const secret = process.env.BLIZZARD_CLIENT_SECRET || config.blizzardClientSecret
    if (id && secret) {return { id, secret }}
    // nincs fallback
    throw new Error('Nincs Blizzard API kulcs. Add meg a BLIZZARD_CLIENT_ID / ' +
        'BLIZZARD_CLIENT_SECRET env változóban, vagy a userData/config.json ' +
        'blizzardClientId / blizzardClientSecret mezőjében.')
}

async function getAccessToken(): Promise<string> {
    const { id, secret } = getCredentials()
    const response = await fetch('https://oauth.battle.net/token', {
        method: 'POST', headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64')
        },
        body: 'grant_type=client_credentials'
    })
    if (!response.ok) {
        throw new Error(`Blizzard OAuth hiba: HTTP ${response.status}`)
    }
    const data = await response.json();
    if (!data.access_token) {
        throw new Error('Blizzard OAuth: nincs access_token a válaszban')
    }
    return data.access_token;
}

interface BlizzardCard {
    id: number
    name: string
    cardTypeId: number
    attack?: number
    health?: number
    text?: string
    image?: string
    cropImage?: string
    keywordIds?: number[]
    minionTypeId?: number
    multiTypeIds?: number[]
    battlegrounds?: {
        tier?: number
        hero?: boolean
        image?: string
        imageGold?: string
        upgradeId?: number
        duosOnly?: boolean
        solosOnly?: boolean
    }
}

interface BlizzardCardPage {
    cards: BlizzardCard[]
    cardCount: number
}

interface BlizzardKeyword {
    id: number
    name: string
}

export interface HsjsonCard {
    id: string
    dbfId?: number
    name?: string
    type?: string
    text?: string
    attack?: number
    health?: number
    techLevel?: number
    race?: string
    races?: string[]
    mechanics?: string[]
    isBattlegroundsPoolMinion?: boolean
    isBattlegroundsPoolSpell?: boolean
}

async function fetchJson<T>(url: string, headers: Record<string, string>): Promise<T> {
    const res = await fetch(url, { headers })
    if (!res.ok) {
        throw new Error(`Blizzard API hiba: HTTP ${res.status} (${url})`)
    }
    return res.json() as Promise<T>
}

async function fetchAllBgCards(token: string): Promise<BlizzardCard[]> {
    const headers = { 'Authorization': `Bearer ${token}` } //500 kartya / oldal, végén egy tömbe rakjuk
    const baseUrl = 'https://eu.api.blizzard.com/hearthstone/cards?gameMode=battlegrounds&locale=en_US&pageSize=500'
    const firstData = await fetchJson<BlizzardCardPage>(`${baseUrl}&page=1`, headers)
    const pageCount = Math.ceil(firstData.cardCount / 500)
    const rest = await Promise.all(Array.from({ length: pageCount - 1 }, (_, i) =>
        fetchJson<BlizzardCardPage>(`${baseUrl}&page=${i + 2}`, headers)))
    return [firstData, ...rest].flatMap(d => d.cards)
}

// Trinketek, külön type szűrő kell.
async function fetchTrinkets(token: string): Promise<BlizzardCard[]> {
    const headers = { 'Authorization': `Bearer ${token}` }
    const baseUrl = 'https://eu.api.blizzard.com/hearthstone/cards?gameMode=battlegrounds&locale=en_US&pageSize=500&type=trinket'
    const firstData = await fetchJson<BlizzardCardPage>(`${baseUrl}&page=1`, headers)
    const pageCount = Math.ceil(firstData.cardCount / 500)
    const rest = await Promise.all(Array.from({ length: pageCount - 1 }, (_, i) =>
        fetchJson<BlizzardCardPage>(`${baseUrl}&page=${i + 2}`, headers)))
    return [firstData, ...rest].flatMap(d => d.cards)
}

// Harc közben ható trinket a kártyaszövege alapján
const TRINKET_COMBAT_RE = /avenge|attacks\b|\bdies?\b|\bdie\b|summon|is reborn|this combat|each combat|per combat|in combat|deathrattles? trigger|trigger .*deathrattle/i
function combatTrinketIds(trinkets: BlizzardCard[]): number[] {
    return trinkets.filter(c => {
        const t = plainText(c.text)
        return TRINKET_COMBAT_RE.test(t) && !/outside combat/i.test(t)
    }).map(c => c.id)
}

async function fetchKeywordMap(token: string): Promise<Record<number, string>> {
    try {
        const meta = await fetchJson<BlizzardKeyword[]>('https://eu.api.blizzard.com/hearthstone/metadata/keywords?locale=en_US',
            { 'Authorization': `Bearer ${token}` })
        const map: Record<number, string> = {}
        for (const kw of meta) map[kw.id] = normalizeKeywordName(kw.name)
        return map
    } catch (e) {
        console.warn('[CardFetcher] metadata/keywords nem elérhető, kézi fallback:', e)
        return BG_KEYWORD_IDS
    }
}
const CACHE_TTL_MS = 12 * 60 * 60 * 1000 // 12 óra
const CACHE_VERSION = 10

function cacheFile(): string {return path.join(app.getPath('userData'), 'bg-cards-cache.json')}
function readCache(): { fetchedAt: number; cards: BgCard[]; heroes: HeroCard[]; minionArt: Record<number, string>; combatTrinkets: number[] } | null {
    try {
        if (!fs.existsSync(cacheFile())) {
            return null
        }
        const data = JSON.parse(fs.readFileSync(cacheFile(), 'utf8'))
        if (data.version !== CACHE_VERSION || !Array.isArray(data.heroes)) {
            return null
        }
        return data
    } catch {
        return null
    }
}

function writeCache(cards: BgCard[], heroes: HeroCard[], minionArt: Record<number, string>, combatTrinkets: number[]): void {
    try {
        fs.writeFileSync(cacheFile(), JSON.stringify({ version: CACHE_VERSION, fetchedAt: Date.now(), cards, heroes, minionArt, combatTrinkets }))
    } catch (e) {
        console.warn('[CardFetcher] cache írási hiba:', e)
    }
}

//kártyakép minden minionra, tier nélküli tokenekre is
function mapMinionArt(allCards: BlizzardCard[]): Record<number, string> {
    const art: Record<number, string> = {}
    for (const card of allCards) {
        if (card.cardTypeId === 4) {
            const img = card.battlegrounds?.image || card.image
            if (img) {
                art[card.id] = img
            }
        }
    }
    return art
}

// Hősök az ellenfél-ikonokhoz
function mapHeroes(allCards: BlizzardCard[]): HeroCard[] {
    return allCards.filter((card: BlizzardCard) => card.cardTypeId === 3 || card.battlegrounds?.hero).map((card: BlizzardCard): HeroCard => ({
            dbfId: card.id,
            name: card.name,
            cropUrl: card.cropImage || card.battlegrounds?.image || card.image || '',
            imageUrl: card.battlegrounds?.image || card.image || '',
        }))
}

// Nem modellezett harci mechanikára utaló szöveg
const UNMODELED_COMBAT_RE = /start of combat|avenge|after (this|a|an|your)|whenever|the first time|rally/i
function hasUnmodeledCombat(text: string | undefined): boolean {
    if (!text) {return false}
    return UNMODELED_COMBAT_RE.test(plainText(text))
}

// a Blizzard API markupot ad vissza
function plainText(text: string | undefined): string {
    if (!text) {return ''}
    return text.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
}

function mapCards(allCards: BlizzardCard[], keywordMap: Record<number, string>): BgCard[] {
    // tier elsődlegesen az API-ból; a kézi tiers.json csak fallback
    const fallbackTiers = tiers as Record<string, number>
    const tierOf = (card: BlizzardCard): number | undefined => card.battlegrounds?.tier ?? fallbackTiers[card.id.toString()]
    const toKeywords = (card: BlizzardCard): string[] => (card.keywordIds ?? []).map(id => keywordMap[id]).filter(Boolean)

    const minions = allCards.filter((card: BlizzardCard) => card.cardTypeId === 4 &&
        card.attack !== undefined && !card.battlegrounds?.hero && tierOf(card) !== undefined).map((card: BlizzardCard): BgCard => ({
            id: card.id,
            name: card.name,
            attack: card.attack ?? 0,
            health: card.health ?? 0,
            imageUrl: card.battlegrounds?.image || card.image || '',
            cropUrl: card.cropImage || card.battlegrounds?.imageGold || card.battlegrounds?.image || card.image || '', //kivagott kep a kártya keresohoz
            goldenDbfId: card.battlegrounds?.upgradeId,
            keywords: toKeywords(card),
            tribes: [...new Set(([card.minionTypeId, ...(card.multiTypeIds ?? [])] as unknown[]).filter((t): t is number =>
                typeof t === 'number').map(t => t.toString()))],
            tier: tierOf(card)!,
            isSpell: false,
            text: plainText(card.text),
            unmodeledCombat: hasUnmodeledCombat(card.text),
            duosOnly: !!card.battlegrounds?.duosOnly,
            solosOnly: !!card.battlegrounds?.solosOnly,
        }))

    // tavern spell
    const SPELL_TYPE_IDS = new Set([5, 40, 42])
    const spells = allCards.filter((card: BlizzardCard) => SPELL_TYPE_IDS.has(card.cardTypeId) && !card.battlegrounds?.hero && tierOf(card) !== undefined).map((card: BlizzardCard): BgCard => ({
            id: card.id,
            name: card.name,
            attack: 0,
            health: 0,
            imageUrl: card.battlegrounds?.image || card.image || '',
            cropUrl: card.cropImage || card.battlegrounds?.image || card.image || '',
            keywords: toKeywords(card),
            tribes: [],
            tier: tierOf(card)!,
            isSpell: true,
            text: plainText(card.text),
        }))
    return [...minions, ...spells]
}
const HSJSON_CARDS_URL = 'https://api.hearthstonejson.com/v1/latest/enUS/cards.json'
const HSJSON_RACE_IDS: Record<string, string> = {
    DRAENEI: '2', UNDEAD: '11', MURLOC: '14', DEMON: '15', MECHANICAL: '17',
    ELEMENTAL: '18', BEAST: '20', PIRATE: '23', DRAGON: '24', ALL: '26',
    QUILBOAR: '43', NAGA: '92', ABERRATION: '126',
}
const HSJSON_KEYWORDS: Record<string, string> = {
    TAUNT: 'Taunt', DIVINE_SHIELD: 'Divine Shield', STEALTH: 'Stealth',
    BATTLECRY: 'Battlecry', WINDFURY: 'Windfury', MEGA_WINDFURY: 'Mega-Windfury',
    DEATHRATTLE: 'Deathrattle', DISCOVER: 'Discover', POISONOUS: 'Poisonous',
    VENOMOUS: 'Venomous', MAGNETIC: 'Magnetic', REBORN: 'Reborn', AVENGE: 'Avenge',
}

const hsjsonImage = (cardId: string) => `https://art.hearthstonejson.com/v1/bgs/latest/enUS/256x/${cardId}.png`
const hsjsonTile = (cardId: string) => `https://art.hearthstonejson.com/v1/tiles/${cardId}.png`

export function mapHsjsonSupplement(hsCards: HsjsonCard[], knownIds: Set<number>): { cards: BgCard[]; minionArt: Record<number, string> } {
    const cards: BgCard[] = []
    const minionArt: Record<number, string> = {}
    for (const c of hsCards) {
        const isMinion = c.isBattlegroundsPoolMinion === true && c.type === 'MINION'
        const isSpell = c.isBattlegroundsPoolSpell === true
        if (!isMinion && !isSpell) {continue}
        if (typeof c.dbfId !== 'number' || knownIds.has(c.dbfId) || typeof c.techLevel !== 'number') {continue}
        const text = plainText(c.text?.replace(/\[x\]/gi, ''))
        const races: string[] = c.races ?? (c.race ? [c.race] : [])
        cards.push({
            id: c.dbfId,
            name: c.name ?? c.id,
            attack: isMinion ? c.attack ?? 0 : 0,
            health: isMinion ? c.health ?? 0 : 0,
            imageUrl: hsjsonImage(c.id),
            cropUrl: hsjsonTile(c.id),
            keywords: [...new Set((c.mechanics ?? []).map(m => HSJSON_KEYWORDS[m]).filter(Boolean))],
            tribes: isMinion ? [...new Set(races.map(r => HSJSON_RACE_IDS[r]).filter(Boolean))] : [],
            tier: c.techLevel,
            isSpell,
            text,
            unmodeledCombat: isMinion ? hasUnmodeledCombat(text) : undefined,
            duosOnly: isMinion ? false : undefined,
            solosOnly: isMinion ? false : undefined,
        })
        if (isMinion) {
            minionArt[c.dbfId] = hsjsonImage(c.id)
        }
    }
    return { cards, minionArt }
}

async function fetchHsjsonSupplement(knownIds: Set<number>): Promise<{ cards: BgCard[]; minionArt: Record<number, string> }> {
    try {
        const res = await fetch(HSJSON_CARDS_URL)
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`)
        }
        return mapHsjsonSupplement(await res.json() as HsjsonCard[], knownIds)
    } catch (e) {
        console.warn('[CardFetcher] hsjson pótlás nem elérhető:', e)
        return { cards: [], minionArt: {} }
    }
}

const goldenImages = new Map<number, Promise<string | null>>()
let tokenCache: { token: Promise<string>; at: number } | null = null

function cachedToken(): Promise<string> {
    // a Blizzard token 24 óráig él; óránként refresh
    if (!tokenCache || Date.now() - tokenCache.at > 3600_000) {
        tokenCache = { token: getAccessToken(), at: Date.now() }
        tokenCache.token.catch(() => { tokenCache = null })
    }
    return tokenCache.token
}

export function fetchGoldenImage(goldenDbfId: number): Promise<string | null> {
    if (!Number.isInteger(goldenDbfId) || goldenDbfId <= 0) {
        return Promise.resolve(null)
    }
    let p = goldenImages.get(goldenDbfId)
    if (!p) {
        p = (async () => {
            const card = await fetchJson<BlizzardCard>(`https://eu.api.blizzard.com/hearthstone/cards/${goldenDbfId}?gameMode=battlegrounds&locale=en_US`,
                { 'Authorization': `Bearer ${await cachedToken()}` })
            return card.battlegrounds?.imageGold || null
        })().catch(e => {
            console.warn('[CardFetcher] arany kép nem elérhető:', goldenDbfId, e)
            goldenImages.delete(goldenDbfId)   // hiba után a következő hover újra próbálja
            return null
        })
        goldenImages.set(goldenDbfId, p)
    }
    return p
}

let inFlight: Promise<CardFetchResult> | null = null

// több párhuzamos IPC hívás se indítson több letöltést
export async function fetchBgCards(): Promise<CardFetchResult> {
    if (!inFlight) {
        inFlight = doFetch()
    }
    const result = await inFlight
    if (result.error) {
        inFlight = null
    }
    return result
}

async function doFetch(): Promise<CardFetchResult> {
    const cached = readCache()
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
        console.log(`[CardFetcher] cache-ből: ${cached.cards.length} kártya + ${cached.heroes.length} hős`)
        return { cards: cached.cards, heroes: cached.heroes, minionArt: cached.minionArt, combatTrinkets: cached.combatTrinkets, fromCache: true, error: null }
    }
    try {
        const token = await getAccessToken()
        const [allCards, keywordMap, trinkets] = await Promise.all([fetchAllBgCards(token), fetchKeywordMap(token), fetchTrinkets(token).catch(e => { console.warn('[CardFetcher] trinketek nem elérhetők:', e);
            return [] as BlizzardCard[]
        })])
        const blizzardCards = mapCards(allCards, keywordMap)
        const supplement = await fetchHsjsonSupplement(new Set(allCards.map(c => c.id)))
        const cards = [...blizzardCards, ...supplement.cards]
        const heroes = mapHeroes(allCards)
        const minionArt = { ...supplement.minionArt, ...mapMinionArt(allCards) }
        const combatTrinkets = combatTrinketIds(trinkets)
        writeCache(cards, heroes, minionArt, combatTrinkets)
        console.log(`[CardFetcher] API-ból: ${blizzardCards.length} kártya + ${supplement.cards.length} ` +
            `hsjson-pótlás + ${heroes.length} hős + ${trinkets.length} trinket`)
        return { cards, heroes, minionArt, combatTrinkets, fromCache: false, error: null }
    } catch (e: unknown) {
        // API hiba
        const msg = e instanceof Error ? e.message : String(e)
        console.error('[CardFetcher] letöltési hiba:', msg)
        return {
            cards: cached?.cards ?? [],
            heroes: cached?.heroes ?? [],
            minionArt: cached?.minionArt ?? {},
            combatTrinkets: cached?.combatTrinkets ?? [],
            fromCache: !!cached, error: msg
        }
    }
}
