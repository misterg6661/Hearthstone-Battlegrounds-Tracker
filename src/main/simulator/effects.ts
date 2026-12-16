
import type { Minion } from '../../../shared/types'
import { pick, type Rng } from './rng'

// A szimuláció belső minion állapota
export interface CombatMinion extends Minion {
    seq: number // azonosito atck sorendhez
    maxHealth?: number // a harc eleji élet
    gained?: CombatMinion[] //combat alatt szerzett valamit?
    killedBy?: CombatMinion // mi nyirta ki
    avengeCount?: number    // Avenge-számláló (harconként újraindul)
    used?: boolean          //hatas eldurrant?
}

export interface EffectCtx {
    friends: CombatMinion[]     //dead/aktivalodo minion oldal
    enemies: CombatMinion[]
    rng: Rng
    summon(side: CombatMinion[], at: number, minion: Partial<Minion>): CombatMinion | null     // idézés a megadott pozícióra(max 7)
    deadIndex: number     // dead minion pozisss
    beetleBonus: { attack: number; health: number }
    lobster: { attack: number; health: number }
    deadAberrations: CombatMinion[] //ab deadth
    addToHand(count: number): void // lap kezbe
    buffDeity(attack: number, health: number): void
    attackNow(m: CombatMinion): void //tamad azonal
    hand: Minion[] | null
    side: SideState
}

export interface SideState {
    undeadAttack: number
    beastAura: { attack: number; health: number } // mind1ik +x/+x
    spellBuff: { attack: number; health: number }
    bloodGem: { attack: number; health: number }
}

export type DeathrattleHandler = (self: CombatMinion, ctx: EffectCtx) => void
//segédek

function token(name: string, attack: number, health: number, extra: Partial<Minion> = {}): Partial<Minion> {
    return { cardId: `token:${name}`, name, attack, health, techLevel: 1, ...extra }
}

// normál és golden
function pair<T>(id: string, make: (k: number) => T, goldenId = `${id}_G`): Record<string, T> {
    return { [id]: make(1), [goldenId]: make(2) }
}

function sd(m: Minion, attack: number, health: number): [number, number] {
    const d = m.scriptData
    return d && (d[0] > 0 || d[1] > 0) ? [d[0], d[1]] : [attack, health]
}

function summonTokens(ctx: EffectCtx, count: number, t: Partial<Minion>) {
    for (let i = 0; i < count; i++) {
        ctx.summon(ctx.friends, ctx.deadIndex + i, t)
    }
}

//beetle(nem aktiv)

const BEETLE_ID = 'BG28_603t'
export const isBeetle = (m: Minion) => m.cardId === BEETLE_ID || m.cardId === `${BEETLE_ID}_G`

function summonBeetle(ctx: EffectCtx, golden: boolean) {
    const base = golden ? 4 : 2
    summonTokens(ctx, 1, {
        cardId: golden ? `${BEETLE_ID}_G` : BEETLE_ID, name: 'Beetle', techLevel: 1, golden, beast: true,
        attack: base + ctx.beetleBonus.attack, health: base + ctx.beetleBonus.health,
    })
}

export const SCORPID_BONUS: Record<string, number> = { 'BG36_209': 5, 'BG36_209_G': 10 }
export const LOBSTER_ID = 'BG36_202'
const LOBSTER_STEP = { attack: 2, health: 1 }
const LOBSTER_TIER = 3
export const isLobster = (m: Minion) => m.cardId === LOBSTER_ID || m.cardId === `${LOBSTER_ID}_G`
export const isBeast = (m: Minion) => !!m.beast || isBeetle(m) || isLobster(m)
export const isRace = (m: Minion, race: string) => m.race === race || m.race === 'ALL' || (race === 'BEAST' && isBeast(m))
export function initialLobsterValue(board: Minion[]): { attack: number; health: number } {
    let best = { ...LOBSTER_STEP }
    for (const m of board) {
        if (!isLobster(m) || !m.scriptData) {
            continue
        }
        const k = m.golden ? 2 : 1
        const a = Math.floor(m.scriptData[0] / k), h = Math.floor(m.scriptData[1] / k)
        if (a > best.attack) {
            best = { attack: a, health: h }
        }
    }
    return best
}

function lobsterDeathrattle(golden: boolean): DeathrattleHandler {
    const k = golden ? 2 : 1
    return (_s, ctx) => {
        const beasts = ctx.friends.filter(isBeast)
        if (beasts.length > 0) {
            const t = beasts[Math.floor(ctx.rng() * beasts.length)]
            t.attack += ctx.lobster.attack * k
            t.health += ctx.lobster.health * k
        }
        ctx.lobster.attack += LOBSTER_STEP.attack
        ctx.lobster.health += LOBSTER_STEP.health
    }
}

export function lobsterToken(golden: boolean): Partial<Minion> {
    const k = golden ? 2 : 1
    return {
        cardId: golden ? `${LOBSTER_ID}_G` : LOBSTER_ID, name: 'Tasty Lobster',
        attack: 2 * k, health: k, deathrattle: true, beast: true, golden, techLevel: LOBSTER_TIER,
    }
}

// Titus Rivendare: dRx2 gold dRx3
export const DEATHRATTLE_EXTRA_TRIGGERS: Record<string, number> = { 'BG25_354': 1, 'BG25_354_G': 2 }

//CLEAVE-megbassza a szomszedot is
export const CLEAVE_IDS = new Set<string>([
    'BG_GVG_113',       // Foe Reaper 4000
    'TB_BaconUps_153',  // Foe Reaper 4000 (golden)
    'BG26_817', 'BG26_817_G', //blade collector
])

//deathrattle (dR)

//sneed hero power
function shredderDeathrattle(count: number): DeathrattleHandler {
    return (_s, ctx) => {
        for (let i = 0; i < count && ctx.hand && ctx.hand.length > 0; i++) {
            const best = ctx.hand.reduce((b, m) => m.health > b.health ? m : b)
            if (!ctx.summon(ctx.friends, ctx.deadIndex + i, { ...best, divineShield: true })) {
                return
            }
            ctx.hand.splice(ctx.hand.indexOf(best), 1)
        }
    }
}

export const DEATHRATTLES: Record<string, DeathrattleHandler> = {
    ...pair('BG21_HERO_030t', k => shredderDeathrattle(k)),
    [LOBSTER_ID]: lobsterDeathrattle(false),
    [`${LOBSTER_ID}_G`]: lobsterDeathrattle(true),

    // Harmless Bonehead: Summon two 1/1 Skeletons
    'BG28_300': (_s, ctx) => summonTokens(ctx, 2, token('Skeleton', 1, 1, { race: 'UNDEAD' })),
    'BG28_300_G': (_s, ctx) => summonTokens(ctx, 2, token('Skeleton', 2, 2, { golden: true, race: 'UNDEAD' })),

    // Cord Puller: Summon a 1/1 Microbot
    'BG29_611': (_s, ctx) => summonTokens(ctx, 1, token('Microbot', 1, 1)),
    'BG29_611_G': (_s, ctx) => summonTokens(ctx, 1, token('Microbot', 2, 2, { golden: true })),

    // Buzzing Vermin / Forest Rover / Ravaging Scorpid: Summon a 2/2 Beetle (+ bónusz)
    'BG31_803': (_s, ctx) => summonBeetle(ctx, false),
    'BG31_803_G': (_s, ctx) => summonBeetle(ctx, true),
    'BG31_801': (_s, ctx) => summonBeetle(ctx, false),
    'BG31_801_G': (_s, ctx) => summonBeetle(ctx, true),
    'BG36_209': (_s, ctx) => summonBeetle(ctx, false),
    'BG36_209_G': (_s, ctx) => summonBeetle(ctx, true),

    // Turquoise Skitterer: Your Beetles have +5/+5 this game. Summon a 2/2 Beetle.
    'BG31_809': (_s, ctx) => { growBeetles(ctx, 5); summonBeetle(ctx, false) },
    'BG31_809_G': (_s, ctx) => { growBeetles(ctx, 10); summonBeetle(ctx, true) },

    // Cadaver Caretaker: Summon three 1/1 Skeletons
    'BG30_125': (_s, ctx) => summonTokens(ctx, 3, token('Skeleton', 1, 1, { race: 'UNDEAD' })),
    'BG30_125_G': (_s, ctx) => summonTokens(ctx, 3, token('Skeleton', 2, 2, { golden: true, race: 'UNDEAD' })),

    // Handless Forsaken: Summon a 2/1 Hand with Reborn
    'BG25_010': (_s, ctx) => summonTokens(ctx, 1, token('Hand', 2, 1, { reborn: true, race: 'UNDEAD' })),
    'BG25_010_G': (_s, ctx) => summonTokens(ctx, 1, token('Hand', 4, 2, { reborn: true, golden: true, race: 'UNDEAD' })),

    // Auto Assembler: Summon an Ancestral Automaton (alap 3/4 — a játékbeli skálázás nem látszik)
    'BG32_172': (_s, ctx) => summonTokens(ctx, 1, token('Ancestral Automaton', 3, 4)),
    'BG32_172_G': (_s, ctx) => summonTokens(ctx, 1, token('Ancestral Automaton', 6, 8, { golden: true })),

    // Sewer Lord: Summon two Sewer Rats that summon 2/3 Turtles with Taunt
    'BG35_604': (_s, ctx) => summonTokens(ctx, 2, token('Sewer Rat', 3, 2, { deathrattle: true, cardId: 'token:sewer-rat' })),
    'BG35_604_G': (_s, ctx) => summonTokens(ctx, 2, token('Sewer Rat', 6, 4, { deathrattle: true, golden: true, cardId: 'token:sewer-rat-g' })),
    'token:sewer-rat': (_s, ctx) => summonTokens(ctx, 1, token('Turtle', 2, 3, { taunt: true })),
    'token:sewer-rat-g': (_s, ctx) => summonTokens(ctx, 1, token('Turtle', 4, 6, { taunt: true, golden: true })),

    // Nadina the Red: Give 3 friendly Dragons Divine Shield (golden: 6). A logban mindig a még
    // pajzs nélküli sárkányok kapták.
    'BGS_040': (_s, ctx) => shieldDragons(ctx, 3),
    'TB_BaconUps_154': (_s, ctx) => shieldDragons(ctx, 6),

    // Underrot Spawn: Summon an 0/2 Tentacle with Taunt (golden: kettőt). Give your minions +X Attack.
    'BG36_116': underrot(1),
    'BG36_116_G': underrot(2),

    // Y'Shaarj: Summon your first 2 Aberrations that died this combat with their maximum stats
    'BGFYM_011': yshaarj(2),
    'BGFYM_011_G': yshaarj(4),

    // N'raqi Sapper, Unwilling Slacker, Shipwrecked Rascal, Imp-lusionist, Razorfen Flapper, Gormling
    // Gourmet, Firescale Hoarder, Nightmare Par-tea Guest, Locked-up Mutineer, Rescue Bot, Conveyor
    // Construct, Draconic Warden, Leyline Surfacer, Highkeeper Ra, Generous Geomancer (Duos)
    ...Object.assign({}, ...['BG36_103', 'BG36_101', 'BG33_821', 'BG36_731', 'BG34_682', 'BG32_336', 'BG32_820',
        'BG32_111', 'BG36_521', 'BG36_854', 'BG34_171', 'BG34_633', 'BG35_881', 'BG34_319', 'BGDUO_111']
        .map(id => pair<DeathrattleHandler>(id, k => (_s, ctx) => ctx.addToHand(k)))),

    // Leeroy the Reckless: Destroy the minion that killed this.
    ...pair<DeathrattleHandler>('BG23_318', () => (self) => {
        if (self.killedBy && self.killedBy.health > 0) {
            self.killedBy.health = 0
        }
    }),

    // Scarlet Skull: Give a friendly Undead +1/+2.
    ...pair<DeathrattleHandler>('BG25_022', k => (_s, ctx) => {
        const pool = ctx.friends.filter(m => isRace(m, 'UNDEAD'))
        if (pool.length > 0) {
            const t = pick(ctx.rng, pool); t.attack += k; t.health += 2 * k
        }
    }),

    // Mummifier: Give a different friendly Undead Reborn (golden: kettőnek).
    ...pair<DeathrattleHandler>('BG28_309', k => (_s, ctx) => {
        for (let i = 0; i < k; i++) {
            const pool = ctx.friends.filter(m => isRace(m, 'UNDEAD') && !m.reborn)
            if (pool.length === 0) {
                return
            }
            pick(ctx.rng, pool).reborn = true
        }
    }),

    // Plaguerunner: Your Undead have +X Attack this game (a harcban idézettek is).
    ...pair<DeathrattleHandler>('BG34_690', k => (self, ctx) => {
        const [x] = sd(self, 2 * k, 0)
        ctx.side.undeadAttack += x
        for (const m of ctx.friends) if (isRace(m, 'UNDEAD')) {
            m.attack += x
        }
    }),

    // Goldrinn: Your Beasts have +X/+Y until next turn (a később idézett Beastek is).
    ...pair<DeathrattleHandler>('BGS_018', k => (self, ctx) => {
        const [a, h] = sd(self, 4 * k, 4 * k)
        ctx.side.beastAura.attack += a
        ctx.side.beastAura.health += h
        for (const m of ctx.friends) if (isBeast(m)) {
            m.attack += a; m.health += h
        }
    }, 'TB_BaconUps_085'),

    // Ship Master Eudora: Give your minions +6/+6.
    ...pair<DeathrattleHandler>('BG33_828', k => (_s, ctx) => {
        for (const m of ctx.friends) { m.attack += 6 * k; m.health += 6 * k }
    }),

    // Showy Cyclist: Give all your Naga +X/+Y.
    ...pair<DeathrattleHandler>('BG31_925', k => (self, ctx) => {
        const [a, h] = sd(self, 2 * k, 2 * k)
        for (const m of ctx.friends) if (isRace(m, 'NAGA')) {
            m.attack += a; m.health += h
        }
    }),

    // Ghastcoiler: Summon 2 random Deathrattle minions g:4
    ...pair<DeathrattleHandler>('BGS_008', k => (self, ctx) => {
        const n = self.scriptData?.[0] || 2 * k
        for (let i = 0; i < n; i++) {
            const lvl = 1 + Math.floor(ctx.rng() * 6)
            ctx.summon(ctx.friends, ctx.deadIndex + i, token('Deathrattle minion', lvl + 1, lvl + 1,
                { deathrattle: true, techLevel: lvl }))
        }
    }, 'TB_BaconUps_057'),

    // Eternal Summoner: Summon 1 Eternal Knight (golden: 2).
    ...pair<DeathrattleHandler>('BG25_009', k => (_s, ctx) => {
        for (let i = 0; i < k; i++) ctx.summon(ctx.friends, ctx.deadIndex + i, eternalKnight(ctx.friends))
    }),

    // C'Thrax Wrecker (Duos, +4/+4)
    ...pair<DeathrattleHandler>('BG36_113', k => (self, ctx) => ctx.buffDeity(...sd(self, 2 * k, k))),
    ...pair<DeathrattleHandler>('BG36_318', k => (self, ctx) => ctx.buffDeity(...sd(self, 2 * k, k))),
    ...pair<DeathrattleHandler>('BGDUO_701', k => (_s, ctx) => ctx.buffDeity(4 * k, 4 * k)),
    // Friendly Geist: +X Attack; Dark Puppeteer: +4 Health; Sanguine Champion: Blood Gem +X/+Y
    ...pair<DeathrattleHandler>('BG32_880', k => (self, ctx) => { ctx.side.spellBuff.attack += sd(self, k, 0)[0] }),
    ...pair<DeathrattleHandler>('BG36_104', k => (_s, ctx) => { ctx.side.spellBuff.health += 4 * k }),
    ...pair<DeathrattleHandler>('BG23_017', k => (self, ctx) => {
        const [a, h] = sd(self, k, k)
        ctx.side.bloodGem.attack += a
        ctx.side.bloodGem.health += h
    }),
}

//Deity
export const isDeity = (m: Minion) => /^BGFYM_0(00|11)(_G)?$/.test(m.cardId) || m.cardId === 'token:deity'
// C'Thun: stat szetkuldes
export const CTHUN_SPLIT: Record<string, number> = { 'BGFYM_000': 1, 'BGFYM_000_G': 2 }

function yshaarj(n: number): DeathrattleHandler {
    return (_s, ctx) => {
        ctx.deadAberrations.slice(0, n).forEach((m, i) => ctx.summon(ctx.friends, ctx.deadIndex + i, {
            ...m, health: m.maxHealth ?? m.health, seq: undefined, gained: undefined,
        } as Partial<Minion>))
    }
}

function underrot(tentacles: number): DeathrattleHandler {
    return (self, ctx) => {
        summonTokens(ctx, tentacles, token('Tentacle', 0, 2,
            { cardId: 'BGFYM_002t', taunt: true, aberration: true, race: 'ABERRATION' }))
        const x = self.scriptData?.[0] ?? tentacles
        for (const m of ctx.friends) m.attack += x
    }
}

// Eternal Knight
const ETERNAL_KNIGHT = 'BG25_008'
export function eternalKnight(board: CombatMinion[]): Partial<Minion> {
    const on = board.find(m => m.cardId === ETERNAL_KNIGHT)
    return { cardId: ETERNAL_KNIGHT, name: 'Eternal Knight', techLevel: 2, race: 'UNDEAD', reborn: true, attack: on ? on.attack : 4, health: on ? on.maxHealth ?? on.health : 2 }
}

function shieldDragons(ctx: EffectCtx, n: number) {
    const pool = ctx.friends.filter(m => isRace(m, 'DRAGON') && !m.divineShield)
    for (let i = 0; i < n && pool.length > 0; i++) {
        const t = pick(ctx.rng, pool)
        t.divineShield = true
        pool.splice(pool.indexOf(t), 1)
    }
}

// Wildfire Elemental: "After this attacks and kills a minion, deal excess damage to an adjacent
export const EXCESS_DAMAGE: Record<string, number> = { 'BGS_126': 1, 'TB_BaconUps_166': 2 }

//enchant dR
const FROSTLING_ID = 'BG26_537'
export const ENCHANT_DEATHRATTLES: Record<string, DeathrattleHandler> = {
    // Tamsin heropower
    'BG20_HERO_282e2': (self, ctx) => {
        for (const m of ctx.friends) { m.attack += self.attack; m.health += self.maxHealth ?? 1 }
    },
    // Sky Golem Portrait: "Deathrattle: Give your minions +2/+2 permanently."
    'BG35_MagicItem_740e2': (_s, ctx) => { for (const m of ctx.friends) { m.attack += 2; m.health += 2 } },
    // Jarred Frostling: "Deathrattle: Summon a Flourishing Frostling"
    'BG30_MagicItem_952e': (_s, ctx) => {
        const on = ctx.friends.find(m => m.cardId === FROSTLING_ID || m.cardId === `${FROSTLING_ID}_G`)
        summonTokens(ctx, 1, { cardId: FROSTLING_ID, name: 'Flourishing Frostling', techLevel: 5, race: 'ELEMENTAL',
            attack: on ? on.attack : 5, health: on ? on.maxHealth ?? on.health : 5 })
    },
}

// Fish of N'Zoth: "After a different friendly Deathrattle minion dies in combat, gain its stats
export const FISH_GAINS: Record<string, number> = { 'TB_BaconShop_HP_105t': 1, 'TB_BaconUps_307': 2 }

function growBeetles(ctx: EffectCtx, n: number) {
    ctx.beetleBonus.attack += n
    ctx.beetleBonus.health += n
    for (const m of ctx.friends) if (isBeetle(m)) { m.attack += n; m.health += n }
}

//RALLY
export interface RallyCtx {
    friends: CombatMinion[]
    target: CombatMinion
    rng: Rng
    playGems(on: CombatMinion, count: number): void //blodgemet ver másra
    bloodGem: { attack: number; health: number }     // az oldal Blood Gem értéke
    summonRight(self: CombatMinion, minion: Partial<Minion>): CombatMinion | null     // null, ha nincs hely
    hand: Minion[] | null
    spellBuff: { attack: number; health: number } //tavern spell buffs
    enemies: CombatMinion[]
    addToHand(count: number): void
    buffDeity(attack: number, health: number): void
    attackWith(m: CombatMinion, target: CombatMinion): void
}
export type RallyHandler = (self: CombatMinion, ctx: RallyCtx) => void

// normál és golden (dupla) változat egyszerre
function both(id: string, make: (mult: number) => RallyHandler): Record<string, RallyHandler> {
    return { [id]: make(1), [`${id}_G`]: make(2) }
}

// Mighty Dragonbreath
const DRAGONBREATH_BASE = { attack: 3, health: 2 }
function castDragonbreath(ctx: RallyCtx) {
    const a = DRAGONBREATH_BASE.attack + ctx.spellBuff.attack
    const h = DRAGONBREATH_BASE.health + ctx.spellBuff.health
    for (const m of ctx.friends) {
        const times = 1 + (isRace(m, 'DRAGON') ? 1 : 0) + (m.divineShield ? 1 : 0)
        m.attack += a * times
        m.health += h * times
    }
}

export const RALLY: Record<string, RallyHandler> = {
    // Bonker: This plays a Blood Gem on all your other minions.
    ...both('BG20_104', k => (self, ctx) => {
        for (const m of [...ctx.friends]) if (m !== self) {
            ctx.playGems(m, k)
        }
    }),
    // Razorfen Vineweaver: This plays 3 permanent Blood Gems on itself.
    ...both('BG33_883', k => (self, ctx) => ctx.playGems(self, 3 * k)),
    // Tusked Camper: This plays a Blood Gem on itself.
    ...both('BG33_886', k => (self, ctx) => ctx.playGems(self, k)),
    // Sanguine Refiner: Your Blood Gems give an extra +1/+2 this game.
    ...both('BG33_885', k => (_self, ctx) => { ctx.bloodGem.attack += k; ctx.bloodGem.health += 2 * k }),
    // Glim Guardian: Gain +2 Attack.
    ...both('BG29_888', k => (self) => { self.attack += 2 * k }),
    // Wolf Pup: Give your other minions +4/+1.
    ...both('BG36_207', k => (self, ctx) => {
        for (const m of ctx.friends) if (m !== self) { m.attack += 4 * k; m.health += k }
    }),
    // Flittering Bat: Summon a 1/1 Beast.
    ...both('BG36_200', k => (self, ctx) => ctx.summonRight(self, { name: 'Bat token', attack: k, health: k, techLevel: 1, beast: true })),
    // Hoarding Hyena: Summon a Tasty Lobster (golden: Golden Tasty Lobster).
    ...both('BG36_210', k => (self, ctx) => ctx.summonRight(self, lobsterToken(k === 2))),
    // Heroic Underdog: Gain the target's Attack.
    ...both('BG34_604', () => (self, ctx) => { self.attack += ctx.target.attack }),
    // Expert Aviator: Summon the highest-Attack Murloc from your hand for this combat only
    ...both('BG34_140', k => (self, ctx) => {
        if (!ctx.hand) {
            return
        }
        for (let i = 0; i < k; i++) {
            const murlocs = ctx.hand.filter(m => isRace(m, 'MURLOC'))
            if (murlocs.length === 0) {
                return
            }
            const best = murlocs.reduce((b, m) => m.attack > b.attack ? m : b)
            if (!ctx.summonRight(self, { ...best })) {
                return
            }
            ctx.hand.splice(ctx.hand.indexOf(best), 1)
        }
    }),
    // Bile Spitter: Give another friendly Murloc Venomous (golden: kettőnek). Csak olyan kapja, akin még nincs.
    ...both('BG33_318', k => (self, ctx) => {
        for (let i = 0; i < k; i++) {
            const pool = ctx.friends.filter(m => m !== self && isRace(m, 'MURLOC') && !m.venomous)
            if (pool.length === 0) {
                return
            }
            pick(ctx.rng, pool).venomous = true
        }
    }),
    // Crimson Vindicator: Cast Mighty Dragonbreath (golden: kétszer — a logban két spell entitás).
    ...both('BG36_241', k => (_self, ctx) => { for (let i = 0; i < k; i++) castDragonbreath(ctx) }),

    //kártyát adó Rallyk: Roadboar (Blood Gem), Bronze Timewalker, Bramble Tunneler, Bigwig....
    ...Object.assign({}, ...['BG20_101', 'BG36_242', 'BG36_331', 'BG33_822', 'BG36_204', 'BG34_319'].map(id => both(id, k => (_self, ctx) => ctx.addToHand(k)))),
    // Sin'dorei Straight Shot: Remove Reborn and Taunt from the target.
    ...both('BG25_016', () => (_self, ctx) => { ctx.target.reborn = false; ctx.target.taunt = false }),
    // Heroic Broodmother: Gain Divine Shield.
    ...both('BG36_849', () => (self) => { self.divineShield = true }),
    // Blue Whelp: Your Tavern spells give an extra +X Health this game.
    ...both('BG33_924', k => (self, ctx) => { ctx.spellBuff.health += self.scriptData?.[0] || k }),
    // C'Thrax Wrecker (Duos): Give your Deity +4/+4.
    ...both('BGDUO_701', k => (_self, ctx) => ctx.buffDeity(4 * k, 4 * k)),
    // The Last One Standing: Give a friendly minion of each type +X/+Y.
    ...both('BG34_320', k => (self, ctx) => {
        const [a, h] = self.scriptData && self.scriptData[0] > 0 ? self.scriptData : [15 * k, 15 * k]
        const races = new Set(ctx.friends.map(m => m.race).filter(r => r && r !== 'ALL' && r !== 'INVALID'))
        for (const race of races) {
            const t = pick(ctx.rng, ctx.friends.filter(m => isRace(m, race!)))
            t.attack += a
            t.health += h
        }
    }),
    // Obsidian Ravager: Deal damage equal to this minion's Attack to the target and an adjacent minion
    ...both('BG27_017', k => (self, ctx) => {
        const i = ctx.enemies.indexOf(ctx.target)
        const adjacent = [ctx.enemies[i - 1], ctx.enemies[i + 1]].filter(m => !!m)
        const hit = k === 2 || adjacent.length <= 1 ? adjacent : [pick(ctx.rng, adjacent)]
        for (const m of [ctx.target, ...hit]) {
            if (m.divineShield) {
                m.divineShield = false
            }
            else {
                m.health -= self.attack
            }
        }
    }),
    // Jailbird Juggernaut: Summon a Golem with this minion's stats to attack the target first.
    ...both('BG36_333', () => (self, ctx) => {
        const golem = ctx.summonRight(self, { name: 'Golem', attack: self.attack, health: self.health, techLevel: 1 })
        if (golem) ctx.attackWith(golem, ctx.target)
    }),
}

// Prodigious Tusker: "Whenever another friendly minion attacks, this plays a Blood Gem on it."
export const HAND_RALLY = new Set(['BG34_140', 'BG34_140_G'])
export const TUSKER_GEMS: Record<string, number> = { 'BG33_430': 1, 'BG33_430_G': 2 }
// Geomagus Roogug: "Whenever a Blood Gem is played on this, this plays a Blood Gem on a different friendly minion."
export const ROOGUG_IDS = new Set(['BG28_583', 'BG28_583_G'])

//HARCON KÍVÜLI HATÁSOK
export const NO_COMBAT_EFFECT = new Set([
    'BG32_873', 'BG26_174', 'BG27_005', 'BG26_963', 'BGFYM_005', 'BG34_142', 'BG36_243', 'BG26_354',
    'BG36_640', 'BG36_703', 'BG36_762', 'BG36_733', 'BG36_245', 'BG36_730', 'BG36_108', 'BG26_523',
    'BG36_106', 'BG31_177', 'BG32_330', 'BG28_741', 'BG36_853', 'BG26_810', 'BG36_851', 'BG36_362',
    'BG27_016', 'BG36_097', 'BG34_170t', 'BG34_170t2', 'BG34_170t3', 'BG36_704', 'BG34_856',
    'BG36_921', 'BG31_812', 'BG36_620', 'BG28_707', 'BG26_149', 'BG36_622', 'BG31_810', 'BG36_111',
    'BG36_364', 'BG36_848', 'BG32_324',
    'BGDUO33_150', 'BGDUO_110', 'BGDUO_112', 'BGDUO_115', 'BGDUO31_212', 'BGDUO_114', 'BGDUO_117',
    'BGDUO_125', 'BGDUO31_203', 'BGDUO31_207',
])

const baseId = (cardId: string) => cardId.replace(/_G$/, '')
export const hasNoCombatEffect = (cardId: string) => NO_COMBAT_EFFECT.has(baseId(cardId))

//ÚJ HARCI TRIGGEREK
// Cage Gnawer: Whenever a friendly Beast attacks, give your Beasts +X/+Y.
export const CAGE_GNAWER = new Set(['BG36_211', 'BG36_211_G'])
// Roaring Recruiter: Whenever another friendly Dragon attacks, give it +X/+Y.
export const ROARING_RECRUITER = new Set(['BG29_816', 'BG29_816_G'])
// Devout Hellcaller: After another friendly Demon deals damage, gain +X/+Y permanently.
export const HELLCALLER = new Set(['BG33_155', 'BG33_155_G'])
// De-volition-ist: After this attacks, deal damage equal to its Attack to the highest-Health enemy minion.
export const DEVOLITIONIST: Record<string, number> = { 'BG36_102': 1, 'BG36_102_G': 2 }
// Deathstrider: After a friendly Rally minion attacks, trigger your left-most Deathrattle.
export const DEATHSTRIDER: Record<string, number> = { 'BG36_208': 1, 'BG36_208_G': 2 }
// Barrier Banshee: After a friendly minion is Reborn, gain Divine Shield and +X/+Y.
export const BARRIER_BANSHEE = new Set(['BG36_514', 'BG36_514_G'])
// Snazzy Phantom: After a friendly minion is Reborn, give stats equal to its Attack to your right-most Undead.
export const SNAZZY_PHANTOM: Record<string, number> = { 'BG36_515': 1, 'BG36_515_G': 2 }
// Humming Bird: Start of Combat: For the rest of this combat, your Beasts have +1 Attack.
export const HUMMING_BIRD: Record<string, number> = { 'BG26_805': 1, 'BG26_805_G': 2 }
// Lurking Leviathan: Whenever you summon a Beast, give it +X Attack and improve this permanently.
export const LURKING_LEVIATHAN: Record<string, number> = { 'BG35_602': 1, 'BG35_602_G': 2 }
// Very Hungry Winterfinner: Whenever this takes damage, give a minion in your hand +2/+1.
export const WINTERFINNER: Record<string, number> = { 'BG29_300': 1, 'BG29_300_G': 2 }
// Relentless Deflector: Has Taunt while this has Divine Shield. Avenge (X): Gain Divine Shield.
export const DEFLECTOR = new Set(['BG34_405', 'BG34_405_G'])
// The Shadow of Doubt: Whenever a card is added to your hand, give your Deity +4/+5.
export const SHADOW_OF_DOUBT: Record<string, number> = { 'BG36_109': 1, 'BG36_109_G': 2 }
// Diremuck Forager: Start of Combat: When you have space, summon the highest-Attack Murloc from your hand for this combat only.
export const DIREMUCK: Record<string, number> = { 'BG27_556': 1, 'BG27_556_G': 2 }

// Avenge (N)
export interface AvengeDef { n: number; run(self: CombatMinion, ctx: EffectCtx): void }
export const AVENGE: Record<string, AvengeDef> = {
    // Eternal Tycoon: Avenge (5): Summon an Eternal Knight. It attacks immediately.
    ...pair<AvengeDef>('BG34_403', k => ({ n: 5, run: (self, ctx) => {
        for (let i = 0; i < k; i++) {
            const knight = ctx.summon(ctx.friends, ctx.friends.indexOf(self) + 1, eternalKnight(ctx.friends))
            if (knight) {
                ctx.attackNow(knight)
            }
        }
    } })),
    // Relentless Deflector: Avenge (X): Gain Divine Shield (és vele Tauntot).
    ...pair<AvengeDef>('BG34_405', () => ({ n: 3, run: (self) => { self.divineShield = true; self.taunt = true } })),
}

export const isRallyMinion = (cardId: string) => !!RALLY[cardId]
