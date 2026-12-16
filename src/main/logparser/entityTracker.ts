import type { Minion, PlayerStats, OpponentInfo, SideExtras, HeroOffer, ShopOffer } from '../../../shared/types'

export interface TrackedEntity {
    id: number
    cardId: string
    name: string
    tags: Map<string, string>
}

export interface CombatSnapshot {
    turn: number
    myBoard: Minion[]
    enemyBoard: Minion[]
    myTier: number
    enemyTier: number
    myHp: number
    enemyHp: number
    damageCap: number | null
    opponentPlayerId: number | null
    opponentHeroCardId?: string | null
    mySide?: SideExtras
    enemySide?: SideExtras
    preAttack?: { side: 'my' | 'enemy'; index: number }
    firstAttacker?: 'my' | 'enemy'
}

export type TrackerEvent =
    // logTime: a CREATE_GAME sor ideje (helyi, HH:MM:SS.fffffff) — ebből lesz a meccs azonosítója
    | { type: 'GAME_START'; logTime?: string }
    | { type: 'COMBAT_SNAPSHOT'; snapshot: CombatSnapshot }
    | { type: 'PLAYER_STATS'; stats: PlayerStats }
    | { type: 'OPPONENTS'; opponents: OpponentInfo[] }
    | { type: 'TIER7_AVAILABLE' }
    | { type: 'BG_GAME_DETECTED' }
    // a harc log-blokkja véget ért; a képernyőn az animáció még megy
    | { type: 'COMBAT_LOG_END'; attackCount: number; damageDealt: number; damageTaken: number }
    // a harc ANIMÁCIÓJA is véget ért a képernyőn: a játékos visszaért a boltba
    | { type: 'COMBAT_ANIM_END' }
    // a meccs vége a KÉPERNYŐN: az utolsó harc animációja után jatek jóval előbb jelzi)
    | { type: 'GAME_OVER_ANIM' }

const GS_POWER = 'GameState.DebugPrintPower() - '
const GS_GAME = 'GameState.DebugPrintGame() - '
const PT_POWER = 'PowerTaskList.DebugPrintPower() - '
const RE_LINE_TIME = /^D (\d{2}:\d{2}:\d{2}(?:\.\d+)?) /
const RE_PT_TURN = /^\s*TAG_CHANGE Entity=GameEntity tag=TURN value=(\d+)/
const RE_PT_PLAYSTATE_END = /^\s*TAG_CHANGE Entity=(.+?) tag=PLAYSTATE value=(?:LOST|WON)/
const RE_TAG_LINE = /^\s*tag=(\S+) value=(\S+)/
const RE_FULL_CREATE = /^\s*FULL_ENTITY - Creating ID=(\d+) CardID=(\S*)/
const RE_FULL_UPDATE = /^\s*FULL_ENTITY - Updating (\[.+?\]) CardID=(\S*)/
const RE_SHOW = /^\s*SHOW_ENTITY - Updating Entity=(.+?) CardID=(\S*)/
const RE_CHANGE = /^\s*CHANGE_ENTITY - Updating Entity=(.+?) CardID=(\S*)/
const RE_HIDE = /^\s*HIDE_ENTITY - Entity=(.+?) tag=(\S+) value=(\S+)/
const RE_TAG_CHANGE = /^\s*TAG_CHANGE Entity=(.+?) tag=(\S+) value=(\S+)/
const RE_PLAYER = /^\s*Player EntityID=(\d+) PlayerID=(\d+)/
const RE_PLAYER_NAME = /^\s*PlayerID=(\d+), PlayerName=(.+)$/
const RE_BUILD = /^\s*BuildNumber=(\d+)/
export const baseHeroCardId = (cardId: string) => cardId.replace(/_SKIN_\w+$/, '') // a hős skinek cardId-je
const OFFER_TAGS = new Set(['CONTROLLER', 'ZONE', 'CARDTYPE'])
const RE_BRACKET_ID = /id=(\d+)/
const RE_BRACKET_NAME = /entityName=(.+?) id=\d+/
const RE_BRACKET_CARDID = /cardId=(\S*?)[\] ]/
const RE_ATTACK_BLOCK = /^\s*BLOCK_START BlockType=ATTACK/
const IMMEDIATE_ATTACKERS = /^BG36_849(_G)?$/
const MAX_DEFERRED_ATTACKS = 6
const ILLIDAN_WINGMEN_HP = 'TB_BaconShop_HP_069'
const RE_ATTACKER_ID = /BlockType=ATTACK Entity=(?:(\d+)|\[[^\]]*? id=(\d+) )/
const REAL_TB_MINION = /^TB_Bacon(Ups_|Shop_HP_\d+t|Shop_HERO_\d+_Buddy(_G)?$)/
const isHelperCardId = (cardId: string) => (cardId.startsWith('TB_Bacon') && !REAL_TB_MINION.test(cardId)) || cardId.startsWith('Bacon')
const isFakeHero = (cardId: string) => cardId === 'TB_BaconShop_HERO_PH' || cardId === 'TB_BaconShopBob'
const DEAD_ZONES = new Set(['GRAVEYARD', 'REMOVEDFROMGAME']) // a szellem-másolatok már nem élő hősök
const TAVERN_ENCHANT_CARD_ID = 'TB_BaconShop_8P_PlayerE'
const DEITY_CARD_ID = 'BG_OldGod'
const DEITY_BY_DBF: Record<number, string> = {
    130610: 'BGFYM_000', 134633: 'BGFYM_000_G', // C'Thun
    132532: 'BGFYM_011', 134634: 'BGFYM_011_G', // Y'Shaarj
}
const BEETLE_BUFF_CARD_ID = 'BG31_808pe'
const UNDEAD_ATTACK_CARD_ID = 'BG25_011pe'
const ABERRATION_RACES = new Set(['ABERRATION', 'ALL'])
const BEAST_RACES = new Set(['BEAST', 'ALL'])
const SECRET_CARD_PREFIX = 'TB_Bacon_Secrets_'
const BLOOD_GEM_BASE = 1
const FREE_REFRESH_ENCHANT_ID = 'Bacon_Free_Refresh_Player_Ench'
const DEATHRATTLES_TRIGGERED_TAG = '4639'

export class EntityTracker {
    private entities = new Map<number, TrackedEntity>()
    private playerEntityIdByPlayerId = new Map<number, number>()
    private playerNameById = new Map<number, string>()
    private myPlayerId: number | null = null
    private pending: TrackedEntity | null = null
    private phase: 'shop' | 'combat' = 'shop'
    private turn = 0
    private snapshotArmed = false
    private combatChunks = 0
    private combatFirstEntityId = 0
    private foughtBoards = new Map<number, { board: Minion[]; lastSeenTurn: number }>()
    private pendingOpponent: { playerId: number; board: Minion[]; turn: number } | null = null
    private attackBlocks = 0                          // hány ATTACK blokk volt az aktuális harcban
    private lastSnapshot: CombatSnapshot | null = null  // a valós sebzés méréséhez (HP különbség)
    private deferredSnapshot: CombatSnapshot | null = null
    private deferredAttacks = 0
    private myHeroId: number | null = null
    private lastMyBoard: Minion[] = []
    private tierUpsByPlayerId = new Map<number, { tier: number; turn: number }[]>()
    private tier7Seen = false          // láttunk-e már tier 7-et ebben a játékban
    private tier7Announced = false     // az eseményt csak egyszer küldjük ki
    private damageCapValue: number | null = null
    private damageCapEnabled = true                // Top 4-nél a játék kikapcsolja
    private maxTechLevel = 6
    private bgGameAnnounced = false
    private bgGameDetected = false
    private shopOfferCounts = new Map<string, number>()
    private countedOfferIds = new Set<number>()
    private tavernEnchantIds = new Set<number>()
    private heroOfferIds = new Set<number>()
    private pickedHeroOfferId: number | null = null
    private shopOffers = new Map<number, { turn: number; cardType: 'minion' | 'spell'; bought: boolean }>()
    private gameBuild: string | null = null
    private lastStatsJson = ''
    private lastOpponentsJson = ''
    private battleTag: string

    constructor(battleTag: string) {this.battleTag = battleTag}

    // Egy log sor feldolgozása. Ismeretlen sor SOHA nem dobhat kivételt.
    processLine(line: string): TrackerEvent[] {
        try {
            return this.processLineUnsafe(line)
        } catch {
            return []
        }
    }

    // A filewatcher minden beolvasott chunk után hívja
    onChunkEnd(): TrackerEvent[] {
        const events: TrackerEvent[] = []
        this.countShopOffers()
        if (this.snapshotArmed) {
            this.combatChunks++
            if (this.combatChunks >= 6) {
                events.push(...(this.deferredSnapshot ? this.flushDeferredSnapshot() : this.takeSnapshot()))
            }
        }

        const stats = this.computePlayerStats()
        if (stats) {
            const json = JSON.stringify(stats)
            if (json !== this.lastStatsJson) {
                this.lastStatsJson = json
                events.push({ type: 'PLAYER_STATS', stats })
            }
        }
        const opponents = this.computeOpponents()
        const oppJson = JSON.stringify(opponents)
        if (oppJson !== this.lastOpponentsJson) {
            this.lastOpponentsJson = oppJson
            events.push({ type: 'OPPONENTS', opponents })
        }
        if (this.bgGameDetected && !this.bgGameAnnounced) {
            this.bgGameAnnounced = true
            events.push({ type: 'BG_GAME_DETECTED' })
        }
        if (this.tier7Seen && !this.tier7Announced) {
            this.tier7Announced = true
            events.push({ type: 'TIER7_AVAILABLE' })
        }
        return events
    }

    //sor feldolgozás

    private processLineUnsafe(line: string): TrackerEvent[] {
        // a PowerTaskList-ből csak a shop-körre váltás kell animation over
        const ptIdx = line.indexOf(PT_POWER)
        if (ptIdx >= 0) {
            const payload = line.slice(ptIdx + PT_POWER.length)
            const m = payload.match(RE_PT_TURN)
            if (m) {
                const n = parseInt(m[1])
                if (!isNaN(n) && n % 2 === 1) return [{ type: 'COMBAT_ANIM_END' }]
            }
            const end = payload.match(RE_PT_PLAYSTATE_END)
            if (end && end[1].trim() === this.battleTag) return [{ type: 'GAME_OVER_ANIM' }]
            return []
        }

        let payload: string | null = null
        let isGameDebug = false
        let idx = line.indexOf(GS_POWER)
        if (idx >= 0) {
            payload = line.slice(idx + GS_POWER.length)
        } else {
            idx = line.indexOf(GS_GAME)
            if (idx >= 0) {
                payload = line.slice(idx + GS_GAME.length)
                isGameDebug = true
            }
        }
        if (payload === null) {return []}

        if (isGameDebug) {
            const m = payload.match(RE_PLAYER_NAME)
            if (m) {
                this.registerPlayerName(parseInt(m[1]), m[2].trim())
            }
            const b = payload.match(RE_BUILD)
            if (b) {
                this.gameBuild = b[1]
            }
            return []
        }

        if (payload.includes('CREATE_GAME')) {
            this.resetGame()
            return [{ type: 'GAME_START', logTime: line.match(RE_LINE_TIME)?.[1] }]
        }

        let m: RegExpMatchArray | null

        if ((m = payload.match(RE_TAG_LINE)) && !payload.includes('TAG_CHANGE')) {
            // FULL_ENTITY / SHOW_ENTITY blokk folytatása
            if (this.pending) {
                this.setTag(this.pending, m[1], m[2])
            }
            return []
        }

        if ((m = payload.match(RE_FULL_CREATE))) {
            const id = parseInt(m[1])
            const ent: TrackedEntity = { id, cardId: m[2] ?? '', name: '', tags: new Map() }
            this.noteTavernEnchant(ent)
            this.entities.set(id, ent)
            this.pending = ent
            return []
        }

        if ((m = payload.match(RE_FULL_UPDATE))) {
            const ent = this.resolveRef(m[1])
            if (ent) {
                if (m[2]) {
                    ent.cardId = m[2]
                }
                this.noteTavernEnchant(ent)
                this.pending = ent
            }
            return []
        }

        if ((m = payload.match(RE_SHOW)) || (m = payload.match(RE_CHANGE))) {
            const ent = this.resolveRef(m[1])
            if (ent) {
                if (m[2]) {
                    ent.cardId = m[2]
                }
                this.noteTavernEnchant(ent)
                this.pending = ent
            }
            return []
        }

        if ((m = payload.match(RE_HIDE))) {
            const ent = this.resolveRef(m[1])
            if (ent) {
                this.setTag(ent, m[2], m[3])
            }
            this.pending = null
            return []
        }

        if ((m = payload.match(RE_TAG_CHANGE))) {
            this.pending = null
            return this.handleTagChange(m[1], m[2], m[3])
        }

        if ((m = payload.match(RE_PLAYER))) {
            this.playerEntityIdByPlayerId.set(parseInt(m[2]), parseInt(m[1]))
            return []
        }

        if (RE_ATTACK_BLOCK.test(payload)) {
            // shop fázisban is vannak ATTACK esemenyek, azok nem számítanak
            if (this.phase === 'combat') this.attackBlocks++
            // az első támadásig minden combat-setup lezajlott =snapshot köll
            if (this.snapshotArmed) {
                const m = RE_ATTACKER_ID.exec(payload)
                return this.onArmedAttack(m ? parseInt(m[1] ?? m[2]) : null)
            }
            return []
        }
        return []
    }

    private handleTagChange(ref: string, tag: string, value: string): TrackerEvent[] {
        if (ref === 'GameEntity') {
            // dmg cap (5,10,15, Top 4 off). csaok kövi harc folyamatbelire no
            if (tag === 'BACON_COMBAT_DAMAGE_CAP') {
                const cap = parseInt(value)
                if (!isNaN(cap) && cap > 0) {
                    this.damageCapValue = cap
                }
            }
            if (tag === 'BACON_COMBAT_DAMAGE_CAP_ENABLED') {
                this.damageCapEnabled = value !== '0'
            }

            if (tag === 'TURN') {
                const n = parseInt(value)
                if (!isNaN(n)) {
                    this.turn = n
                    const newPhase = n % 2 === 0 ? 'combat' : 'shop'
                    if (newPhase === 'combat' && this.phase !== 'combat') {
                        this.snapshotArmed = true
                        this.combatChunks = 0
                        this.combatFirstEntityId = 0
                        for (const id of this.entities.keys()) {
                            if (id >= this.combatFirstEntityId) {
                                this.combatFirstEntityId = id + 1
                            }
                        }
                        this.attackBlocks = 0
                    }
                    // combat -> shop: a harc log-blokkja close
                    if (newPhase === 'shop' && this.phase === 'combat') {
                        const late = this.flushDeferredSnapshot()
                        this.snapshotArmed = false
                        this.phase = newPhase
                        return [...late, {
                            type: 'COMBAT_LOG_END',
                            attackCount: this.attackBlocks,
                            ...this.measureCombatDamage(),
                        }]
                    }
                    if (newPhase === 'shop') this.snapshotArmed = false
                    this.phase = newPhase
                }
            }
            return []
        }
        const ent = this.resolveRef(ref)
        if (ent) {
            this.setTag(ent, tag, value)
        }
        return []
    }

    // tier setting az enemhyez
    private setTag(ent: TrackedEntity, tag: string, value: string): void {
        ent.tags.set(tag, value)
        if (OFFER_TAGS.has(tag)) {
            this.noteOffer(ent, tag)
        }
        if (tag.startsWith('BACON_')) {
            this.bgGameDetected = true
        }
        // a lobby max7
        if (tag === 'BACON_MAX_PLAYER_TECH_LEVEL') {
            const v = parseInt(value)
            if (!isNaN(v) && v > this.maxTechLevel) {
                this.maxTechLevel = v
            }
        }

        if (!this.tier7Seen && value === '7' && (tag === 'TECH_LEVEL' || tag === 'PLAYER_TECH_LEVEL')) {
            this.tier7Seen = true
        }
        if (tag === 'PLAYER_TECH_LEVEL') {
            const pid = EntityTracker.num(ent, 'PLAYER_ID', -1)
            const tier = parseInt(value)
            if (pid > 0 && !isNaN(tier) && tier >= 2) {
                let ups = this.tierUpsByPlayerId.get(pid)
                if (!ups) {
                    ups = []; this.tierUpsByPlayerId.set(pid, ups)
                }
                const last = ups.length > 0 ? ups[ups.length - 1].tier : 1
                if (tier > last) {
                    ups.push({ tier, turn: Math.max(1, Math.ceil(this.turn / 2)) })
                }
            }
        }
    }

    // Entity referencia feloldása
    private resolveRef(ref: string): TrackedEntity | null {
        ref = ref.trim()
        if (/^\d+$/.test(ref)) {
            return this.getOrCreate(parseInt(ref))
        }

        if (ref.startsWith('[')) {
            const idm = ref.match(RE_BRACKET_ID)
            if (!idm) {
                return null
            }

            const ent = this.getOrCreate(parseInt(idm[1]))
            const namem = ref.match(RE_BRACKET_NAME)
            if (namem) {
                ent.name = namem[1]
            }
            const cardm = ref.match(RE_BRACKET_CARDID)
            if (cardm && cardm[1] && !ent.cardId) {
                ent.cardId = cardm[1]
            }
            return ent
        }
        // játékosnév (pl. teszt#1234) -> player entity
        for (const [pid, name] of this.playerNameById) {
            if (name === ref) {
                const eid = this.playerEntityIdByPlayerId.get(pid)
                if (eid !== undefined) {
                    return this.getOrCreate(eid)
                }
            }
        }
        // Ismeretlen név = a másik player entitás: a helyőrző harcban az ellenfél nevén szerepel.
        if (this.myPlayerId !== null) {
            const others = [...this.playerEntityIdByPlayerId].filter(([pid]) => pid !== this.myPlayerId)
            if (others.length === 1) {
                return this.getOrCreate(others[0][1])
            }
        }
        return null
    }

    private getOrCreate(id: number): TrackedEntity {
        let ent = this.entities.get(id)
        if (!ent) {
            ent = { id, cardId: '', name: '', tags: new Map() }
            this.entities.set(id, ent)
        }
        return ent
    }

    private registerPlayerName(playerId: number, name: string) {
        this.playerNameById.set(playerId, name)
        if (this.battleTag && name === this.battleTag) {
            this.myPlayerId = playerId
        }
    }

    private resetGame() {
        this.entities.clear()
        this.playerEntityIdByPlayerId.clear()
        this.playerNameById.clear()
        this.myPlayerId = null
        this.pending = null
        this.phase = 'shop'
        this.turn = 0
        this.snapshotArmed = false
        this.attackBlocks = 0
        this.combatFirstEntityId = 0
        this.pendingOpponent = null
        this.lastSnapshot = null
        this.deferredSnapshot = null
        this.myHeroId = null
        this.lastMyBoard = []
        this.foughtBoards.clear()
        this.tierUpsByPlayerId.clear()
        this.tier7Seen = false
        this.tier7Announced = false
        this.bgGameDetected = false
        this.bgGameAnnounced = false
        this.damageCapValue = null
        this.damageCapEnabled = true
        this.maxTechLevel = 6
        this.shopOfferCounts.clear()
        this.countedOfferIds.clear()
        this.tavernEnchantIds.clear()
        this.heroOfferIds.clear()
        this.pickedHeroOfferId = null
        this.shopOffers.clear()
        this.gameBuild = null
        this.lastStatsJson = ''
        this.lastOpponentsJson = ''
    }

    //tag segédek

    private static num(ent: TrackedEntity, tag: string, def = 0): number {
        const v = ent.tags.get(tag)
        if (v === undefined) {
            return def
        }
        const n = parseInt(v)
        return isNaN(n) ? def : n
    }
    private static bool(ent: TrackedEntity, tag: string): boolean {
        return EntityTracker.num(ent, tag) >= 1
    }

    // board / statok

    private minionsInPlay(): TrackedEntity[] {
        const out: TrackedEntity[] = []
        for (const ent of this.entities.values()) {
            if (ent.tags.get('CARDTYPE') === 'MINION' && ent.tags.get('ZONE') === 'PLAY' && !isHelperCardId(ent.cardId)) {
                out.push(ent)
            }
        }
        return out
    }

    private boardOf(controllerId: number): TrackedEntity[] {
        return this.minionsInPlay()
            .filter(e => EntityTracker.num(e, 'CONTROLLER') === controllerId)
            .sort((a, b) => EntityTracker.num(a, 'ZONE_POSITION') - EntityTracker.num(b, 'ZONE_POSITION'))
    }

    // enemy controller lobbykent mas
    private currentEnemyControllerId(): number | null {
        if (this.myPlayerId === null) {
            return null
        }
        const counts = new Map<number, number>()
        for (const e of this.minionsInPlay()) {
            const c = EntityTracker.num(e, 'CONTROLLER')
            if (c !== this.myPlayerId) {
                counts.set(c, (counts.get(c) ?? 0) + 1)
            }
        }
        let best: number | null = null, bestCount = 0
        for (const [c, n] of counts) if (n > bestCount) { best = c; bestCount = n }
        if (best !== null) {
            return best
        }
        for (const pid of this.playerEntityIdByPlayerId.keys()) {
            if (pid !== this.myPlayerId) {
                return pid
            }
        }
        return null
    }

    private heroOf(controllerId: number): TrackedEntity | null {
        for (const ent of this.entities.values()) {
            if (ent.tags.get('CARDTYPE') === 'HERO' && ent.tags.get('ZONE') === 'PLAY' && EntityTracker.num(ent, 'CONTROLLER') === controllerId && !isFakeHero(ent.cardId)) {
                return ent
            }
        }
        return null
    }

    //8 hőse van entitásként PLAYER_ID taggel; innen jön az ellenfelek HP-ja.
    private heroByPlayerId(playerId: number): TrackedEntity | null {
        let best: TrackedEntity | null = null
        for (const ent of this.entities.values()) {
            if (ent.tags.get('CARDTYPE') === 'HERO' && EntityTracker.num(ent, 'PLAYER_ID', -1) === playerId && !isFakeHero(ent.cardId) && !DEAD_ZONES.has(ent.tags.get('ZONE') ?? '')) {
                if (!best || ent.id < best.id) {
                    best = ent
                }
            }
        }
        return best
    }

    // minion entity id + rakuldod enchant cardid
    private attachedEnchants(): Map<number, string[]> {
        const out = new Map<number, string[]>()
        for (const ent of this.entities.values()) {
            if (ent.tags.get('CARDTYPE') !== 'ENCHANTMENT' || ent.tags.get('ZONE') !== 'PLAY' || !ent.cardId) {
                continue
            }
            const target = EntityTracker.num(ent, 'ATTACHED', -1)
            if (target < 0) {
                continue
            }
            const list = out.get(target)
            if (list) {
                list.push(ent.cardId);
            } else {
                out.set(target, [ent.cardId])
            }
        }
        return out
    }

    private toMinion(ent: TrackedEntity, enchants?: Map<number, string[]>): Minion {
        const windfuryVal = EntityTracker.num(ent, 'WINDFURY')
        const shieldVal = EntityTracker.num(ent, 'DIVINE_SHIELD')
        return {
            cardId: ent.cardId,
            name: ent.name || ent.cardId,
            attack: EntityTracker.num(ent, 'ATK'),
            health: EntityTracker.num(ent, 'HEALTH') - EntityTracker.num(ent, 'DAMAGE'),
            taunt: EntityTracker.bool(ent, 'TAUNT'),
            divineShield: shieldVal > 0, ...(shieldVal > 1 && { shieldLayers: shieldVal }),
            cleave: false, // nincs rá tag
            poisonous: EntityTracker.bool(ent, 'POISONOUS'),
            venomous: EntityTracker.bool(ent, 'VENOMOUS'),
            reborn: EntityTracker.bool(ent, 'REBORN'),
            windfury: windfuryVal >= 1,
            megaWindfury: windfuryVal >= 3 || EntityTracker.bool(ent, 'MEGA_WINDFURY'),
            deathrattle: EntityTracker.bool(ent, 'DEATHRATTLE'),
            golden: EntityTracker.bool(ent, 'PREMIUM'),
            techLevel: EntityTracker.num(ent, 'TECH_LEVEL', 1),
            aberration: ABERRATION_RACES.has(ent.tags.get('CARDRACE') ?? ''),
            beast: BEAST_RACES.has(ent.tags.get('CARDRACE') ?? ''),
            scriptData: ent.tags.has('TAG_SCRIPT_DATA_NUM_1') ? [EntityTracker.num(ent, 'TAG_SCRIPT_DATA_NUM_1'), EntityTracker.num(ent, 'TAG_SCRIPT_DATA_NUM_2')] : undefined,
            race: ent.tags.get('CARDRACE'),
            enchants: enchants?.get(ent.id),
        }
    }

    // Az oldal élő entitása a cardId-val mindig a friss
    private latestOwned(cardId: string, controllerId: number): TrackedEntity | null {
        let best: TrackedEntity | null = null
        for (const ent of this.entities.values()) {
            if (ent.cardId === cardId && EntityTracker.num(ent, 'CONTROLLER') === controllerId && !DEAD_ZONES.has(ent.tags.get('ZONE') ?? '') && (!best || ent.id > best.id)) {
                best = ent
            }
        }
        return best
    }

    private sideExtras(controllerId: number): SideExtras {
        const deityEnt = this.latestOwned(DEITY_CARD_ID, controllerId)
        const beetleEnt = this.latestOwned(BEETLE_BUFF_CARD_ID, controllerId)
        const undeadEnt = this.latestOwned(UNDEAD_ATTACK_CARD_ID, controllerId)
        const playerEid = this.playerEntityIdByPlayerId.get(controllerId)
        const playerEnt = playerEid !== undefined ? this.entities.get(playerEid) ?? null : null
        return {
            deity: deityEnt ? {
                remaining: EntityTracker.num(deityEnt, 'TAG_SCRIPT_DATA_NUM_1', 3),
                attack: EntityTracker.num(deityEnt, 'TAG_SCRIPT_DATA_NUM_2', 1),
                health: EntityTracker.num(deityEnt, 'TAG_SCRIPT_DATA_NUM_3', 1),
                cardId: DEITY_BY_DBF[EntityTracker.num(deityEnt, 'TAG_SCRIPT_DATA_NUM_6')],
            } : null,
            beetleBonus: {
                attack: beetleEnt ? EntityTracker.num(beetleEnt, 'TAG_SCRIPT_DATA_NUM_1') : 0,
                health: beetleEnt ? EntityTracker.num(beetleEnt, 'TAG_SCRIPT_DATA_NUM_2') : 0,
            },
            // a BACON_BLOODGEMBUFF* tag enemy entity is rajta van
            bloodGem: playerEnt ? this.bloodGemValue(playerEnt) : { attack: BLOOD_GEM_BASE, health: BLOOD_GEM_BASE },
            spellBuff: playerEnt ? this.spellBuffValue(playerEnt) : { attack: 0, health: 0 },
            trinkets: this.trinketsOf(controllerId),
            secrets: this.secretsOf(controllerId),
            trinketData: this.trinketDataOf(controllerId),
            heroPowers: this.heroPowersOf(controllerId),
            undeadAttack: undeadEnt ? EntityTracker.num(undeadEnt, 'TAG_SCRIPT_DATA_NUM_1') : 0,
            hand: this.handOf(controllerId, controllerId === this.myPlayerId ? 0 : this.combatFirstEntityId),
            deathrattlesTriggered: playerEnt ? EntityTracker.num(playerEnt, DEATHRATTLES_TRIGGERED_TAG) : undefined,
        }
    }

    // A kéz minionjai. A harcban kézből idézett lap LITERALLY_UNPLAYABLE=1 jelölést kap
    private handOf(controllerId: number, minId = 0): Minion[] {
        return [...this.entities.values()]
            .filter(e => e.id >= minId && e.cardId && e.tags.get('ZONE') === 'HAND' && e.tags.get('CARDTYPE') === 'MINION' &&
                EntityTracker.num(e, 'CONTROLLER') === controllerId && !EntityTracker.bool(e, 'LITERALLY_UNPLAYABLE'))
            .sort((a, b) => EntityTracker.num(a, 'ZONE_POSITION') - EntityTracker.num(b, 'ZONE_POSITION'))
            .map(e => this.toMinion(e))
    }

    // Aktív titkok: ZONE=SECRET. A Secret Deity is ott ül, azt a cardId-prefix szűri ki.
    private secretsOf(controllerId: number): string[] {
        const out: string[] = []
        for (const ent of this.entities.values()) {
            if (ent.cardId.startsWith(SECRET_CARD_PREFIX) && EntityTracker.num(ent, 'CONTROLLER') === controllerId && ent.tags.get('ZONE') === 'SECRET') {
                out.push(ent.cardId)
            }
        }
        return out
    }

    // Az oldal trinketjei.
    private trinketsOf(controllerId: number): string[] {
        const ids = new Set<string>()
        for (const ent of this.entities.values()) {
            if (ent.tags.get('CARDTYPE') === 'BATTLEGROUND_TRINKET' && EntityTracker.num(ent, 'CONTROLLER') === controllerId && ent.tags.get('ZONE') === 'PLAY' && ent.cardId) {
                ids.add(ent.cardId)
            }
        }
        return [...ids]
    }

    private static scriptData(ent: TrackedEntity): [number, number] {
        return [EntityTracker.num(ent, 'TAG_SCRIPT_DATA_NUM_1'), EntityTracker.num(ent, 'TAG_SCRIPT_DATA_NUM_2')]
    }

    private trinketDataOf(controllerId: number): Record<string, [number, number]> {
        const out: Record<string, [number, number]> = {}
        for (const ent of this.entities.values()) {
            if (ent.tags.get('CARDTYPE') === 'BATTLEGROUND_TRINKET' && EntityTracker.num(ent, 'CONTROLLER') === controllerId && ent.tags.get('ZONE') === 'PLAY' && ent.cardId) {
                out[ent.cardId] = EntityTracker.scriptData(ent)
            }
        }
        return out
    }

    // Az oldal hősereje
    private heroPowersOf(controllerId: number): { cardId: string; data: [number, number] }[] {
        const out: { cardId: string; data: [number, number] }[] = []
        for (const ent of this.entities.values()) {
            if (ent.tags.get('CARDTYPE') === 'HERO_POWER' && EntityTracker.num(ent, 'CONTROLLER') === controllerId && ent.tags.get('ZONE') === 'PLAY' && ent.cardId && !out.some(h => h.cardId === ent.cardId)) {
                out.push({ cardId: ent.cardId, data: EntityTracker.scriptData(ent) })
            }
        }
        return out
    }

    private heroHp(hero: TrackedEntity | null): number {
        if (!hero) {
            return 30
        }
        return EntityTracker.num(hero, 'HEALTH') - EntityTracker.num(hero, 'DAMAGE') + EntityTracker.num(hero, 'ARMOR')
    }

    private playerTechLevel(playerId: number | null): number {
        if (playerId === null) {
            return 1
        }
        const eid = this.playerEntityIdByPlayerId.get(playerId)
        if (eid === undefined) {
            return 1
        }
        return EntityTracker.num(this.getOrCreate(eid), 'PLAYER_TECH_LEVEL', 1)
    }

    // Az első ATTACK blokk
    private onArmedAttack(attackerId: number | null): TrackerEvent[] {
        const deferred = this.deferredSnapshot
        if (!deferred) {
            return this.takeSnapshot(attackerId)
        }
        const side = this.sideOfAttacker(attackerId)
        if (side && !this.detectPreAttack(attackerId, this.currentEnemyControllerId())) {
            this.deferredSnapshot = null
            const fresh = this.buildSnapshot(null)
            if (fresh) {
                return this.emitSnapshot({ ...fresh.snapshot, firstAttacker: side })
            }
            return this.emitSnapshot(deferred)
        }
        if (++this.deferredAttacks >= MAX_DEFERRED_ATTACKS) {
            return this.flushDeferredSnapshot()
        }
        return []
    }

    private flushDeferredSnapshot(): TrackerEvent[] {
        const deferred = this.deferredSnapshot
        if (!deferred) {
            return []
        }
        this.deferredSnapshot = null
        return this.emitSnapshot(deferred)
    }

    private sideOfAttacker(attackerId: number | null): 'my' | 'enemy' | null {
        if (attackerId === null || this.myPlayerId === null) {
            return null
        }
        if (this.boardOf(this.myPlayerId).some(e => e.id === attackerId)) {
            return 'my'
        }
        const enemyId = this.currentEnemyControllerId()
        if (enemyId !== null && this.boardOf(enemyId).some(e => e.id === attackerId)) {
            return 'enemy'
        }
        return null
    }

    private takeSnapshot(firstAttackerId: number | null = null): TrackerEvent[] {
        const built = this.buildSnapshot(firstAttackerId)
        if (!built) {
            this.snapshotArmed = false
            return []
        }
        const { snapshot, enemyHero, myHero } = built
        // a hover és a session recap a harc eleji board
        this.rememberOpponent(snapshot, enemyHero)
        if (myHero) {
            this.myHeroId = myHero.id
        }
        this.lastMyBoard = snapshot.myBoard

        const attacker = firstAttackerId !== null ? this.entities.get(firstAttackerId) : undefined
        if (snapshot.preAttack && attacker && IMMEDIATE_ATTACKERS.test(attacker.cardId) && !snapshot.mySide?.heroPowers?.some(h => h.cardId === ILLIDAN_WINGMEN_HP) && !snapshot.enemySide?.heroPowers?.some(h => h.cardId === ILLIDAN_WINGMEN_HP)) {
            this.deferredSnapshot = snapshot
            this.deferredAttacks = 0
            return []
        }
        return this.emitSnapshot(snapshot)
    }

    private emitSnapshot(snapshot: CombatSnapshot): TrackerEvent[] {
        this.snapshotArmed = false
        this.lastSnapshot = snapshot
        return [{ type: 'COMBAT_SNAPSHOT', snapshot }]
    }

    private buildSnapshot(firstAttackerId: number | null):
        { snapshot: CombatSnapshot; enemyHero: TrackedEntity | null; myHero: TrackedEntity | null } | null {
        if (this.myPlayerId === null) {
            return null
        }
        const enemyId = this.currentEnemyControllerId()
        const opponentPlayerId = this.detectOpponentPlayerId()
        const myHero = this.heroOf(this.myPlayerId)
        const enemyHero = (enemyId !== null ? this.heroOf(enemyId) : null) ?? (opponentPlayerId !== null ? this.heroByPlayerId(opponentPlayerId) : null)
        const enchants = this.attachedEnchants()
        const enemyBoard = enemyId !== null ? this.boardOf(enemyId).map(e => this.toMinion(e, enchants)) : []
        const enemyTierFromTags = enemyHero ? EntityTracker.num(enemyHero, 'PLAYER_TECH_LEVEL', 0) : 0
        const enemyTierFromBoard = enemyBoard.reduce((mx, m) => Math.max(mx, m.techLevel), 1)
        const enemyTier = enemyTierFromTags || (enemyId !== null && this.playerTechLevel(enemyId) > 1 ? this.playerTechLevel(enemyId) : 0) || enemyTierFromBoard

        const snapshot: CombatSnapshot = {
            turn: Math.floor(this.turn / 2),
            myBoard: this.boardOf(this.myPlayerId).map(e => this.toMinion(e, enchants)), enemyBoard,
            myTier: this.playerTechLevel(this.myPlayerId), enemyTier,
            myHp: this.heroHp(myHero),
            enemyHp: this.heroHp(enemyHero),
            damageCap: this.damageCapEnabled ? this.damageCapValue : null, opponentPlayerId,
            opponentHeroCardId: enemyHero ? baseHeroCardId(enemyHero.cardId) : null,
            mySide: this.sideExtras(this.myPlayerId),
            enemySide: enemyId !== null ? this.sideExtras(enemyId) : undefined,
            preAttack: this.detectPreAttack(firstAttackerId, enemyId),
        }
        return { snapshot, enemyHero, myHero }
    }

    // A normál első támadó a több minionos oldal bal szélső, támadni képes minionja. lehet mas
    private detectPreAttack(attackerId: number | null, enemyId: number | null): CombatSnapshot['preAttack'] {
        if (attackerId === null || this.myPlayerId === null || enemyId === null) {
            return undefined
        }
        const mine = this.boardOf(this.myPlayerId), theirs = this.boardOf(enemyId)
        const leftmost = (b: TrackedEntity[]) => b.find(e => EntityTracker.num(e, 'ATK') > 0)?.id
        const normal = new Set<number | undefined>()
        if (mine.length >= theirs.length) {
            normal.add(leftmost(mine))
        }
        if (theirs.length >= mine.length) {
            normal.add(leftmost(theirs))
        }
        if (normal.has(attackerId)) {
            return undefined
        }
        const myIdx = mine.findIndex(e => e.id === attackerId)
        if (myIdx !== -1) {
            return { side: 'my', index: myIdx }
        }
        const enIdx = theirs.findIndex(e => e.id === attackerId)
        if (enIdx !== -1) {
            return { side: 'enemy', index: enIdx }
        }
        return undefined
    }

    // A harc real sebzes
    private measureCombatDamage(): { damageDealt: number; damageTaken: number } {
        const snap = this.lastSnapshot
        this.lastSnapshot = null
        if (!snap || this.myPlayerId === null) {
            return { damageDealt: 0, damageTaken: 0 }
        }
        const myHpNow = this.heroHp(this.heroOf(this.myPlayerId))
        const enemyHero = snap.opponentPlayerId !== null ? this.heroByPlayerId(snap.opponentPlayerId) : null
        const enemyHpNow = enemyHero ? this.heroHp(enemyHero) : snap.enemyHp
        return {
            damageDealt: snap.enemyHp <= 0 ? 0 : Math.max(0, snap.enemyHp - enemyHpNow),
            damageTaken: Math.max(0, snap.myHp - myHpNow),
        }
    }

    //NEXT_OPPONENT_PLAYER_ID kövi enemy
    private detectOpponentPlayerId(): number | null {
        if (this.myPlayerId === null) {
            return null
        }
        const myHero = this.heroOf(this.myPlayerId)
        const fromHero = myHero ? EntityTracker.num(myHero, 'NEXT_OPPONENT_PLAYER_ID', -1) : -1
        if (fromHero > 0) {
            return fromHero
        }
        const eid = this.playerEntityIdByPlayerId.get(this.myPlayerId)
        if (eid !== undefined) {
            const fromPlayer = EntityTracker.num(this.getOrCreate(eid), 'NEXT_OPPONENT_PLAYER_ID', -1)
            if (fromPlayer > 0) {
                return fromPlayer
            }
        }
        return null
    }

    // Az ellenfél boardja egyelőre függőben marad (lásd pendingOpponent).
    private rememberOpponent(snapshot: CombatSnapshot, enemyHero: TrackedEntity | null) {
        if (snapshot.opponentPlayerId === null || !enemyHero) {
            return
        }
        this.pendingOpponent = {
            playerId: snapshot.opponentPlayerId,
            board: snapshot.enemyBoard,
            turn: snapshot.turn,
        }
    }

    // A függőben lévő ellenfél-board véglegesítése; true, ha volt mit.
    commitPendingOpponent(): boolean {
        const p = this.pendingOpponent
        if (!p) {
            return false
        }
        this.pendingOpponent = null
        this.foughtBoards.set(p.playerId, { board: p.board, lastSeenTurn: p.turn })
        return true
    }

    // Meccs-összegzés sess recaphez
    getGameSummary(): { heroCardId: string; placement: number; board: Minion[] } | null {
        if (this.myPlayerId === null) {
            return null
        }
        const hero = this.heroOf(this.myPlayerId) ?? (this.myHeroId !== null ? this.entities.get(this.myHeroId) ?? null : null)
        if (!hero) {
            return null
        }
        return {
            heroCardId: hero.cardId,
            placement: EntityTracker.num(hero, 'PLAYER_LEADERBOARD_PLACE', 0),
            board: this.lastMyBoard,
        }
    }

    getOpponents(): OpponentInfo[] {return this.computeOpponents()}

    // A lobby összes ellenfele live adattal
    private computeOpponents(): OpponentInfo[] {
        if (this.myPlayerId === null) {
            return []
        }
        const seen = new Set<number>()
        const out: OpponentInfo[] = []
        for (const ent of this.entities.values()) {
            if (ent.tags.get('CARDTYPE') !== 'HERO' || isFakeHero(ent.cardId)) {
                continue
            }
            const pid = EntityTracker.num(ent, 'PLAYER_ID', -1)
            if (pid <= 0 || pid === this.myPlayerId || seen.has(pid)) {
                continue
            }
            const hero = this.heroByPlayerId(pid)
            if (!hero) {
                continue
            }
            seen.add(pid)
            const fought = this.foughtBoards.get(pid)
            const ups = this.tierUpsByPlayerId.get(pid) ?? []
            out.push({
                playerId: pid,
                leaderboardPlace: EntityTracker.num(hero, 'PLAYER_LEADERBOARD_PLACE', 0),
                heroCardId: hero.cardId,
                heroName: hero.name || hero.cardId,
                health: EntityTracker.num(hero, 'HEALTH') - EntityTracker.num(hero, 'DAMAGE'),
                armor: EntityTracker.num(hero, 'ARMOR'),
                techLevel: Math.max(EntityTracker.num(hero, 'PLAYER_TECH_LEVEL', 1), ups.length > 0 ? ups[ups.length - 1].tier : 1),
                fought: !!fought,
                board: fought?.board ?? [],
                lastSeenTurn: fought?.lastSeenTurn ?? 0,
                tierUps: ups,
            })
        }
        return out.sort((a, b) => a.playerId - b.playerId)
    }

    // Egy Blood Gem értéke: az alap +1/+1 + playe buff
    private bloodGemValue(player: TrackedEntity): { attack: number; health: number } {
        return {
            attack: BLOOD_GEM_BASE + EntityTracker.num(player, 'BACON_BLOODGEMBUFFATKVALUE'),
            health: BLOOD_GEM_BASE + EntityTracker.num(player, 'BACON_BLOODGEMBUFFHEALTHVALUE'),
        }
    }

    // Tavern spell buff: alap +1/+1
    private spellBuffValue(player: TrackedEntity): { attack: number; health: number } {
        return {
            attack: EntityTracker.num(player, 'TAVERN_SPELL_ATTACK_INCREASE'),
            health: EntityTracker.num(player, 'TAVERN_SPELL_HEALTH_INCREASE'),
        }
    }

    //free refresh Bacon_Free_Refresh_Player_Ench BACON_FREE_REFRESH_COUNT
    private freeRefreshesOf(controllerId: number): number {
        let n = 0
        for (const ent of this.entities.values()) {
            if (ent.cardId === FREE_REFRESH_ENCHANT_ID && EntityTracker.num(ent, 'CONTROLLER') === controllerId) {
                n = Math.max(n, EntityTracker.num(ent, 'BACON_FREE_REFRESH_COUNT'))
            }
        }
        return n
    }

    private computePlayerStats(): PlayerStats | null {
        if (this.myPlayerId === null) {
            return null
        }
        const eid = this.playerEntityIdByPlayerId.get(this.myPlayerId)
        if (eid === undefined) {
            return null
        }
        const player = this.getOrCreate(eid)
        const hero = this.heroOf(this.myPlayerId)
        // következő körös arany
        const shopTurn = Math.max(1, Math.ceil(this.turn / 2))
        const extraGoldNextTurn = EntityTracker.num(player, 'BACON_PLAYER_EXTRA_GOLD_NEXT_TURN')
        const nextTurnGold = Math.min(shopTurn + 3, 10) + extraGoldNextTurn
        const gem = this.bloodGemValue(player)
        const spell = this.spellBuffValue(player)
        return {
            name: this.playerNameById.get(this.myPlayerId) ?? this.battleTag,
            health: hero ? EntityTracker.num(hero, 'HEALTH') - EntityTracker.num(hero, 'DAMAGE') : 0,
            armor: hero ? EntityTracker.num(hero, 'ARMOR') : 0,
            techLevel: EntityTracker.num(player, 'PLAYER_TECH_LEVEL', 1),
            gold: Math.max(0, EntityTracker.num(player, 'RESOURCES') - EntityTracker.num(player, 'RESOURCES_USED')), nextTurnGold, extraGoldNextTurn,
            shopBuffAttack: 0,
            shopBuffHealth: 0,
            bloodGemAttack: gem.attack,
            bloodGemHealth: gem.health,
            spellBuffAttack: spell.attack,
            spellBuffHealth: spell.health,
            freeRefreshes: this.freeRefreshesOf(this.myPlayerId),
        }
    }

    // a tavern-enchantment (Bob kínálatát generáló entitás) nyilvántartása
    private noteTavernEnchant(ent: TrackedEntity): void {
        if (ent.cardId === TAVERN_ENCHANT_CARD_ID) {
            this.tavernEnchantIds.add(ent.id)
        }
    }

    private isTavernOffer(e: TrackedEntity): boolean {
        return e.tags.get('CARDTYPE') === 'MINION' && !!e.cardId && this.tavernEnchantIds.has(EntityTracker.num(e, 'CREATOR', -1))
    }


    getShopMinions(): {
        cardId: string;
        attack: number;
        health: number
    }[]
    {
        if (this.phase !== 'shop') {
            return []
        }
        const out: {
            cardId: string;
            attack: number;
            health: number
        }[] = []
        for (const e of this.entities.values()) {
            if (e.tags.get('ZONE') !== 'PLAY' || !this.isTavernOffer(e)) {
                continue
            }
            if (EntityTracker.num(e, 'CONTROLLER', -1) === this.myPlayerId) {
                continue
            }
            out.push({
                cardId: e.cardId,
                attack: EntityTracker.num(e, 'ATK'),
                health: EntityTracker.num(e, 'HEALTH') - EntityTracker.num(e, 'DAMAGE'),
            })
        }
        return out
    }

    private noteOffer(ent: TrackedEntity, tag: string): void {
        if (this.myPlayerId === null || !ent.cardId) {
            return
        }
        const offer = this.shopOffers.get(ent.id)
        if (offer) {
            if (tag === 'CONTROLLER' && EntityTracker.num(ent, 'CONTROLLER', -1) === this.myPlayerId) {
                offer.bought = true
            }
            return
        }

        const type = ent.tags.get('CARDTYPE')
        const zone = ent.tags.get('ZONE')
        const controller = EntityTracker.num(ent, 'CONTROLLER', -1)
        const mine = controller === this.myPlayerId
        if (type === 'HERO') {
            if (this.turn !== 0 || !mine || isFakeHero(ent.cardId)) {
                return
            }
            if (zone === 'HAND') {
                this.heroOfferIds.add(ent.id)
            }
            if (zone === 'PLAY' && this.heroOfferIds.has(ent.id)) {
                this.pickedHeroOfferId = ent.id
            }
            return
        }
        const cardType = type === 'MINION' ? 'minion' : type === 'BATTLEGROUND_SPELL' ? 'spell' : null
        if (!cardType || zone !== 'PLAY' || mine || controller < 0 || this.phase !== 'shop') {
            return
        }
        this.shopOffers.set(ent.id, { turn: Math.max(1, Math.ceil(this.turn / 2)), cardType, bought: false })
    }

    // A zárolást a mostani tag mutatja (ha a játékos feloldotta akk 0).
    getHeroOffers(): HeroOffer[] {
        const picked = this.pickedHeroOfferId !== null ? this.entities.get(this.pickedHeroOfferId) : undefined
        const pickedId = picked ? baseHeroCardId(picked.cardId) : null
        const out: HeroOffer[] = []
        for (const id of this.heroOfferIds) {
            const ent = this.entities.get(id)
            if (!ent) {
                continue
            }
            const heroCardId = baseHeroCardId(ent.cardId)
            if (out.some(o => o.heroCardId === heroCardId)) {
                continue
            }
            out.push({ heroCardId, picked: heroCardId === pickedId, locked: EntityTracker.bool(ent, 'BACON_LOCKED_MULLIGAN_HERO') })
        }
        return out
    }

    getShopOffers(): ShopOffer[] {
        const out: ShopOffer[] = []
        for (const [id, o] of this.shopOffers) {
            const ent = this.entities.get(id)
            if (!ent) {
                continue
            }
            out.push({
                turn: o.turn, cardId: ent.cardId, cardType: o.cardType,
                tavernTier: EntityTracker.num(ent, 'TECH_LEVEL', 0),
                golden: EntityTracker.bool(ent, 'PREMIUM'),
                bought: o.bought,
            })
        }
        return out
    }

    getGameBuild(): string | null {return this.gameBuild}
    // a lezajlott harcok száma (a páros TURN-ök a harcok)
    getCombatCount(): number {return Math.floor(this.turn / 2)}
    getShopOfferCounts(): Map<string, number> {return this.shopOfferCounts}
    // a következő chunk végén az ellenfél- és statadatok újra kimennek
    invalidateCaches(): void {
        this.lastOpponentsJson = ''
        this.lastStatsJson = ''
    }
    getMaxTechLevel(): number {return this.maxTechLevel}
    private countShopOffers(): void {
        for (const e of this.entities.values()) {
            if (this.countedOfferIds.has(e.id) || !this.isTavernOffer(e)) {
                continue
            }
            this.countedOfferIds.add(e.id)
            this.shopOfferCounts.set(e.cardId, (this.shopOfferCounts.get(e.cardId) ?? 0) + 1)
        }
    }

    // triplazas
    getPairs(): { cardId: string; name: string; count: number }[] {
        if (this.myPlayerId === null) {
            return []
        }
        const counts = new Map<string, { name: string; count: number }>()
        for (const ent of this.entities.values()) {
            const zone = ent.tags.get('ZONE')
            if ((zone === 'PLAY' || zone === 'HAND') && ent.tags.get('CARDTYPE') === 'MINION' && EntityTracker.num(ent, 'CONTROLLER') === this.myPlayerId && !EntityTracker.bool(ent, 'PREMIUM') && !isHelperCardId(ent.cardId) && ent.cardId) {
                const cur = counts.get(ent.cardId)
                if (cur) {
                    cur.count++
                }
                else {
                    counts.set(ent.cardId, { name: ent.name || ent.cardId, count: 1 })
                }
            }
        }
        return [...counts.entries()].filter(([, v]) => v.count >= 2).map(([cardId, v]) => ({ cardId, name: v.name, count: v.count }))
    }
}
