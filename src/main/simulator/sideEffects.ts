import type { Minion } from '../../../shared/types'
import type { Rng } from './rng'
import { isBeast, isRace, type CombatMinion } from './effects'

export interface SideApi {
    board: CombatMinion[]
    rng: Rng
    data: [number, number]
    state: { n: number; used: boolean }   // effektenkénti számláló
    turn: number | undefined
    fullAtStart: boolean        //tele board =7?
    beetleBonus: { attack: number; health: number }
    summon(at: number, m: Partial<Minion>, copy?: boolean): CombatMinion | null
    playGems(on: CombatMinion, count: number): void
    attackNow(m: CombatMinion): void     // tamad egybo
}

export interface SideEffect {
    onSummon?(m: CombatMinion, api: SideApi, isCopy: boolean): void
    onAttack?(attacker: CombatMinion, api: SideApi): void       // a sebzés elott
    afterAttack?(attacker: CombatMinion, api: SideApi): void    //tamadas utan
    onDeath?(dead: CombatMinion, api: SideApi): void
    onKill?(killer: CombatMinion, api: SideApi): void
    onReborn?(m: CombatMinion, api: SideApi): void
    onSpace?(api: SideApi): void                                //ha van hely
}

const val = (api: SideApi, attack: number, health: number): [number, number] =>
    api.data[0] > 0 || api.data[1] > 0 ? api.data : [attack, health]
const buff = (m: CombatMinion, [a, h]: [number, number]) => { m.attack += a; m.health += h }

// Avenge (N):
function avenge(n: number, fire: (api: SideApi) => void): SideEffect {
    return { onDeath: (_d, api) => { if (++api.state.n >= n) { api.state.n = 0; fire(api) } } }
}

const BEETLE_ID = 'BG28_603t'
function beetle(api: SideApi): Partial<Minion> {
    return {
        cardId: BEETLE_ID,
        name: 'Beetle',
        techLevel: 1,
        beast: true,
        race: 'BEAST',
        taunt: true,
        attack: 2 + api.beetleBonus.attack,
        health: 2 + api.beetleBonus.health
    }
}

function copyBest(key: 'attack' | 'health'): SideEffect {
    return {
        onSpace: api => {
            if (api.state.used || api.data[0] !== 1 || api.board.length === 0) {
                return
            }
            if (api.turn !== undefined && api.turn < 7) {
                return
            }
            const best = api.board.reduce((b, m) => m[key] > b[key] ? m : b)
            if (api.summon(api.board.indexOf(best) + 1, { ...best }, true)) {
                api.state.used = true
            }
        },
    }
}

export const SIDE_EFFECTS: Record<string, SideEffect> = {
    // summon effektek
    'BG35_MagicItem_871': { onSummon: (m, api) => { if (isBeast(m)) buff(m, val(api, 6, 6)) } },
    'BG30_MagicItem_540': { onSummon: m => { if (isBeast(m)) m.attack *= 2 } },
    'BG32_MagicItem_301': { onSummon: m => { if (isRace(m, 'MURLOC')) m.divineShield = true } },
    'BG30_MagicItem_886': {
        onSummon: (m, api) => {
            if (api.state.n >= (api.data[0] > 0 ? api.data[0] : 5)) {
                return
            }
            api.state.n++
            m.divineShield = true
        },
    },
    // Fang Anklet: "Your Beasts have +X/+X this combat";
    'BG35_MagicItem_701': { onSummon: (m, api, isCopy) => { if (!isCopy && isBeast(m)) buff(m, val(api, 1, 1)) } },
    // Hammer of Twilight: Your minions have +X/+Y.
    'BG36_MagicItem_403': { onSummon: (m, api, isCopy) => { if (!isCopy) buff(m, val(api, 1, 0)) } },
    'BG36_MagicItem_403t': { onSummon: (m, api, isCopy) => { if (!isCopy) buff(m, val(api, 2, 1)) } },
    // Greybough — Sprout It Out!: Give +1/+2 and Taunt to minions you summon during combat.
    'TB_BaconShop_HP_107': { onSummon: m => { m.attack += 1; m.health += 2; m.taunt = true } },

    //tamadaskor
    // All-Purpose Kibble: Whenever a friendly Beast attacks, give it +3 Attack and permanently improve this.
    'BG32_MagicItem_200': {onAttack: (a, api) => { if (isBeast(a)) { a.attack += val(api, 3, 0)[0] + api.state.n; api.state.n++ } },},
    // Lionfish Portrait: Whenever a friendly Beast attacks, give it +4/+2.
    'BG36_MagicItem_201': { onAttack: (a, api) => { if (isBeast(a)) buff(a, val(api, 4, 2)) } },
    // Faerie Dragon Scale: Whenever a friendly Dragon attacks, give it Divine Shield. (3 times per combat.)
    'BG32_MagicItem_363': {
        onAttack: (a, api) => {
            if (!isRace(a, 'DRAGON') || api.state.n >= (api.data[0] > 0 ? api.data[0] : 3)) {
                return
            }
            api.state.n++
            a.divineShield = true
        },
    },
    // Jar o' Gems: After 2 friendly minions attack each combat, this plays a Blood Gem on all your quilboar (repeaaten van)
    'BG30_MagicItem_546': {
        afterAttack: (_a, api) => {
            if (++api.state.n < 2) {
                return
            }
            api.state.n = 0
            for (const m of [...api.board]) {
                if (isRace(m, 'QUILBOAR')) {
                    api.playGems(m, 1)
                }
            }
        },
    },

    //halálkor / Avenge
    // Beetle Band: Avenge (5): Summon a 2/2 Beetle. Give it Taunt.
    'BG32_MagicItem_860': avenge(5, api => { api.summon(api.board.length, beetle(api)) }),
    'BG32_MagicItem_860t': avenge(7, api => { for (let i = 0; i < 2; i++) api.summon(api.board.length, beetle(api)) }),
    // Staff of the Scourge: Avenge (5): Give a random friendly Undead Reborn.
    'BG30_MagicItem_437': avenge(5, api => {
        const c = api.board.filter(m => isRace(m, 'UNDEAD') && !m.reborn)
        if (c.length > 0) {
            c[Math.floor(api.rng() * c.length)].reborn = true
        }
    }),
    // Eternal Portrait (Greater): After a friendly Undead dies, your Eternal Knights have +4/+2 this game.
    'BG36_MagicItem_216': {
        onDeath: (dead, api) => {
            if (!isRace(dead, 'UNDEAD')) {
                return
            }
            for (const m of api.board) {
                if (m.cardId === 'BG25_008' || m.cardId === 'BG25_008_G') {
                    buff(m, val(api, 4, 2))
                }
            }
        },
    },
    // Deathwhisper Sticker: After a friendly minion is Reborn, give your minions +2/+2.
    'BG36_MagicItem_205': { onReborn: (_m, api) => { for (const m of api.board) buff(m, val(api, 2, 2)) } },
    // Onyxia — Broodmother: Avenge (4): Summon a 1/1 Whelp that attacks immediately.
    'BG22_HERO_305p': avenge(4, api => {
        const [a, h] = val(api, 1, 1)
        const whelp = api.summon(api.board.length, {
            cardId: 'BG22_HERO_305t',
            name: 'Onyxian Whelp',
            attack: a,
            health: h,
            techLevel: 1,
            race: 'DRAGON'
        })
        if (whelp) {
            api.attackNow(whelp)
        }
    }),
    // Rokara — Glory of Combat: After a friendly minion kills an enemy, give it +1 Attack permanently.
    'BG20_HERO_100p': { onKill: killer => { killer.attack += 1 } },
    //ha van hely
    'BG22_HERO_002p': copyBest('attack'),   // Drek'Thar — Frostwolf Fervor
    'BG22_HERO_003p': copyBest('health'),   // Vanndar Stormpike — Stormpike Strength
    // Ozumat — Tentacular: When you have space in combat, summon a 2/2 Tentacle with Taunt.
    'BG23_HERO_201p': {
        onSpace: api => {
            if (api.state.used || !api.fullAtStart) {
                return
            }
            const [a, h] = val(api, 2, 2)
            if (api.summon(api.board.length, { name: 'Tentacle', attack: a, health: h, taunt: true, techLevel: 1 })) {
                api.state.used = true
            }
        },
    },
}

export const DEATHLY_PHYLACTERY = 'BG30_MagicItem_700'   // az első Deathrattle harconként egyszer extra fut
export const EVIL_EXPERIMENT = 'BG36_MagicItem_416'      // a felébredő Deity (C'Thun) Reborn-t kap
export const ILLIDAN_WINGMEN = 'TB_BaconShop_HP_069'     // a két szélső minion azonnal támad
