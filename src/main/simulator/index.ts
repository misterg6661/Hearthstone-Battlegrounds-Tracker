import type { Minion, SideExtras, SimulationInput, SimulationResult } from '../../../shared/types'
import { makeRng, pick, type Rng } from './rng'
import { CLEAVE_IDS, CTHUN_SPLIT, DEATHRATTLES, DEATHRATTLE_EXTRA_TRIGGERS, ENCHANT_DEATHRATTLES, EXCESS_DAMAGE, FISH_GAINS, isBeetle, isRace,
    HAND_RALLY, isDeity, SCORPID_BONUS, RALLY, ROOGUG_IDS, TUSKER_GEMS, initialLobsterValue, type CombatMinion, type EffectCtx,
    isBeast, hasNoCombatEffect, AVENGE, BARRIER_BANSHEE, CAGE_GNAWER, DEATHSTRIDER, DEFLECTOR, DEVOLITIONIST, DIREMUCK,
    HELLCALLER, HUMMING_BIRD, LURKING_LEVIATHAN, ROARING_RECRUITER, SHADOW_OF_DOUBT, SNAZZY_PHANTOM, WINTERFINNER,
    isRallyMinion } from './effects'
import { SIDE_EFFECTS, DEATHLY_PHYLACTERY, EVIL_EXPERIMENT, ILLIDAN_WINGMEN, type SideApi, type SideEffect } from './sideEffects'

const BOARD_LIMIT = 7
const DEFAULT_ITERATIONS = 7500

interface Side {
    board: CombatMinion[]
    nextIdx: number     // támadási pointer: balról jobbra halad, körbefordul
    beetleBonus: { attack: number; health: number }
    deity: { remaining: number; attack: number; health: number; cardId?: string; awakened: boolean; minion?: CombatMinion } | null
    deadAberrations: CombatMinion[]
    bloodGem: { attack: number; health: number }
    spellBuff: { attack: number; health: number }
    lobster: { attack: number; health: number }
    unmodeledTrinkets: number
    secrets: string[]
    deaths: number
    effects: { def: SideEffect; api: SideApi }[]
    flags: Set<string>
    firstDeathrattleUsed: boolean
    undeadAttack: number
    hand: Minion[] | null
    beastAura: { attack: number; health: number }
    fullAtStart: boolean
    deathrattlesTriggered: number | null
}

function makeSide(extras: SideExtras | undefined): Side {
    return {
        board: [], nextIdx: 0,
        lobster: { attack: 2, health: 1 },
        unmodeledTrinkets: extras?.unmodeledTrinkets ?? 0,
        secrets: [...(extras?.secrets ?? [])],
        deaths: 0,
        beetleBonus: { ...(extras?.beetleBonus ?? { attack: 0, health: 0 }) },
        deity: extras?.deity ? { ...extras.deity, awakened: false } : null,
        deadAberrations: [],
        bloodGem: { ...(extras?.bloodGem ?? { attack: 1, health: 1 }) },
        spellBuff: { ...(extras?.spellBuff ?? { attack: 0, health: 0 }) },
        effects: [],
        flags: new Set([...(extras?.trinkets ?? []), ...(extras?.heroPowers ?? []).map(h => h.cardId)]),
        firstDeathrattleUsed: false,
        undeadAttack: extras?.undeadAttack ?? 0,
        hand: extras?.hand ? [...extras.hand] : null,
        beastAura: { attack: 0, health: 0 },
        fullAtStart: false,
        deathrattlesTriggered: extras?.deathrattlesTriggered ?? null,
    }
}
//oldalepites
function attachEffects(fight: Fight, side: Side, extras: SideExtras | undefined, turn: number | undefined): void {
    const sources: { cardId: string; data: [number, number] }[] = [
        ...(extras?.trinkets ?? []).map(cardId => ({ cardId, data: extras?.trinketData?.[cardId] ?? [0, 0] as [number, number] })),
        ...(extras?.heroPowers ?? []),
    ]
    const fullAtStart = side.board.length >= BOARD_LIMIT
    for (const { cardId, data } of sources) {
        const def = SIDE_EFFECTS[cardId]
        if (!def) {
            continue
        }
        side.effects.push({ def, api: {
            board: side.board, rng: fight.rng, data, state: { n: 0, used: false }, turn, fullAtStart,
            beetleBonus: side.beetleBonus,
            summon: (at, m, copy) => insertAt(fight, side, at, m, copy),
            playGems: (on, count) => playGems(fight, side, on, count),
            attackNow: m => { fight.immediate.push({ side, minion: m }) },
        } })
    }
}

const FALLING_SKY_GOLEM = new Set(['BG35_342', 'BG35_342_G'])
const DEITY_TECH_LEVEL = 3

interface Fight {
    a: Side  // saját
    b: Side  // ellenfél
    rng: Rng
    seq: number
    immediate: { side: Side; minion: CombatMinion }[]
    flushing: boolean
}

function toCombatMinion(m: Minion, fight: Fight, side: Side): CombatMinion {
    const cm: CombatMinion = { ...m, cleave: m.cleave || CLEAVE_IDS.has(m.cardId), seq: fight.seq++, maxHealth: m.health }
    const modeled = (!!RALLY[cm.cardId] && (side.hand !== null || !HAND_RALLY.has(cm.cardId))) || !!EXCESS_DAMAGE[cm.cardId] || hasNoCombatEffect(cm.cardId) || isTriggerModeled(cm.cardId, side)
    if (cm.wildcard && !modeled && fight.rng() < 0.35) {
        const t = Math.max(1, cm.techLevel)
        cm.attack += t
        cm.health += t
    }
    return cm
}

function isTriggerModeled(cardId: string, side: Side): boolean {
    return CAGE_GNAWER.has(cardId) || FALLING_SKY_GOLEM.has(cardId) || ROARING_RECRUITER.has(cardId) || HELLCALLER.has(cardId) ||
        !!DEVOLITIONIST[cardId] || !!DEATHSTRIDER[cardId] || BARRIER_BANSHEE.has(cardId) ||
        !!SNAZZY_PHANTOM[cardId] || !!HUMMING_BIRD[cardId] || !!LURKING_LEVIATHAN[cardId] ||
        !!WINTERFINNER[cardId] || !!SHADOW_OF_DOUBT[cardId] || !!AVENGE[cardId] ||
        (!!DIREMUCK[cardId] && side.hand !== null)
}

function otherSide(fight: Fight, side: Side): Side {
    return side === fight.a ? fight.b : fight.a
}

//board műveletek

function removeAt(side: Side, idx: number): CombatMinion {
    const [dead] = side.board.splice(idx, 1)
    if (idx < side.nextIdx) {
        side.nextIdx--
    }
    return dead
}

// copy
function insertAt(fight: Fight, side: Side, idx: number, partial: Partial<Minion>, copy = false): CombatMinion | null {
    if (side.board.length >= BOARD_LIMIT) {
        return null
    } // 7-es limit
    const minion: CombatMinion = {
        cardId: '', name: 'token', attack: 0, health: 1,
        taunt: false, divineShield: false, cleave: false, poisonous: false, venomous: false,
        reborn: false, windfury: false, megaWindfury: false, deathrattle: false,
        golden: false, techLevel: 1,
        ...partial, seq: fight.seq++,
    }
    minion.maxHealth ??= minion.health
    minion.gained = undefined
    const at = Math.max(0, Math.min(idx, side.board.length))
    side.board.splice(at, 0, minion)
    if (at < side.nextIdx) {
        side.nextIdx++
    }
    if (!copy && side.undeadAttack > 0 && isRace(minion, 'UNDEAD')) {
        minion.attack += side.undeadAttack
    }
    if (!copy && isBeast(minion)) {
        minion.attack += side.beastAura.attack
        minion.health += side.beastAura.health
        for (const m of side.board) {
            const k = LURKING_LEVIATHAN[m.cardId]
            if (!k || m === minion) {
                continue
            }
            const x = m.scriptData?.[0] || k
            minion.attack += x
            m.scriptData = [x + k, m.scriptData?.[1] ?? 0]
        }
    }
    for (const e of side.effects) {
        e.def.onSummon?.(minion, e.api, copy)
    }
    return minion
}

//sebzés / halál
function dealDamage(target: CombatMinion, amount: number, poisonKill: boolean): boolean {
    if (amount <= 0) {
        return false
    }
    if (target.divineShield) {
        if (target.shieldLayers && target.shieldLayers > 1) {
            target.shieldLayers--;
            return false;
        }
        target.divineShield = false
        if (DEFLECTOR.has(target.cardId)) {
            target.taunt = false
        }
        return false
    }
    target.health -= amount
    if (poisonKill) {
        target.health = Math.min(target.health, 0)
    }
    return true
}

function makeCtx(fight: Fight, side: Side, deadIndex: number): EffectCtx {
    return {
        friends: side.board,
        enemies: otherSide(fight, side).board,
        rng: fight.rng, deadIndex,
        beetleBonus: side.beetleBonus,
        lobster: side.lobster,
        deadAberrations: side.deadAberrations,
        summon: (boardOf, at, m) => {
            const s = boardOf === fight.a.board ? fight.a : fight.b
            return insertAt(fight, s, at, m)
        },
        addToHand: n => addToHand(side, n),
        buffDeity: (a, h) => buffDeity(side, a, h),
        attackNow: m => { fight.immediate.push({ side, minion: m }) },
        hand: side.hand, side,
    }
}

function addToHand(side: Side, count: number): void {
    for (const m of side.board) {
        const k = SHADOW_OF_DOUBT[m.cardId]
        if (!k) {
            continue
        }
        const [a, h] = m.scriptData && m.scriptData[0] > 0 ? m.scriptData : [4 * k, 5 * k]
        for (let i = 0; i < count; i++) {
            buffDeity(side, a, h)
        }
    }
}

function buffDeity(side: Side, attack: number, health: number): void {
    const deity = side.deity
    if (!deity) {
        return
    }
    if (!deity.awakened) {
        deity.attack += attack
        deity.health += health
    } else if (deity.minion && side.board.includes(deity.minion)) {
        deity.minion.attack += attack
        deity.minion.health += health
    }
}

function processDeaths(fight: Fight): void {
    let changed = true
    let safety = 100
    while (changed && safety-- > 0) {
        changed = false
        for (const side of [fight.a, fight.b]) {
            const idx = side.board.findIndex(m => m.health <= 0)
            if (idx === -1) {
                continue
            }
            changed = true
            const dead = removeAt(side, idx)
            if (hasDeathrattle(dead)) {
                let triggers = 1 + side.board.reduce((n, m) => n + (DEATHRATTLE_EXTRA_TRIGGERS[m.cardId] ?? 0), 0)
                if (side.flags.has(DEATHLY_PHYLACTERY) && !side.firstDeathrattleUsed) {
                    side.firstDeathrattleUsed = true
                    triggers++
                }
                for (let t = 0; t < triggers; t++) runDeathrattle(fight, side, dead, idx)
                if (!FISH_GAINS[dead.cardId]) {
                    for (const m of side.board) {
                        const k = FISH_GAINS[m.cardId]
                        if (k) {
                            m.gained = [...(m.gained ?? []), ...Array<CombatMinion>(k).fill(dead)]
                        }
                    }
                }
            }
            if (dead.aberration && !isDeity(dead)) {
                side.deadAberrations.push(dead)
            }
            const deity = side.deity
            if (dead.aberration && deity && !deity.awakened && --deity.remaining <= 0) {
                deity.awakened = true
                const god = insertAt(fight, side, side.board.length, {
                    cardId: deity.cardId ?? 'token:deity', name: 'Deity', attack: deity.attack, health: deity.health,
                    techLevel: DEITY_TECH_LEVEL, aberration: true, race: 'ABERRATION',
                    golden: deity.cardId?.endsWith('_G') ?? false,
                    deathrattle: !!deity.cardId && !!DEATHRATTLES[deity.cardId],
                    reborn: side.flags.has(EVIL_EXPERIMENT),
                })
                if (god) {
                    deity.minion = god; awakenCThun(fight, side, god)
                }
            }
            onFriendlyDeath(fight, side, dead, idx)
            for (const e of side.effects) {
                e.def.onDeath?.(dead, e.api)
            }
            runAvenge(fight, side)
            if (dead.reborn) {
                const copy = rebornCopy(dead)
                if (FALLING_SKY_GOLEM.has(dead.cardId) && dead.base && side.deathrattlesTriggered !== null) {
                    copy.attack = dead.base.attack + skyGolemStep(dead).attack * side.deathrattlesTriggered
                }
                const back = insertAt(fight, side, idx, copy, !dead.base)
                if (back) {
                    for (const e of side.effects) e.def.onReborn?.(back, e.api)
                    onFriendlyReborn(side, back)
                }
            }
        }
    }
    //When you have space in combat
    for (const side of [fight.a, fight.b]) {
        if (side.board.length >= BOARD_LIMIT) {
            continue
        }
        for (const e of side.effects) {
            e.def.onSpace?.(e.api)
        }
        diremuckOnSpace(fight, side)
    }
}

function skyGolemStep(m: Minion): { attack: number; health: number } {
    const k = m.golden ? 2 : 1
    return { attack: 4 * k, health: 2 * k }
}

function onDeathrattleTriggered(side: Side): void {
    if (side.deathrattlesTriggered !== null) {
        side.deathrattlesTriggered++
    }
    for (const m of side.board) {
        if (!FALLING_SKY_GOLEM.has(m.cardId)) {
            continue
        }
        const st = skyGolemStep(m)
        m.attack += st.attack
        m.health += st.health
    }
}

// Reborn
function rebornCopy(dead: CombatMinion): Partial<Minion> {
    const reset = { reborn: false, killedBy: undefined, avengeCount: undefined, shieldLayers: undefined }
    if (!dead.base) {
        return { ...dead, ...reset, health: 1, divineShield: false }
    }
    const kw = new Set(dead.base.keywords)
    return {
        ...dead, ...reset, enchants: undefined, scriptData: undefined,
        attack: dead.base.attack, health: 1, maxHealth: dead.base.health,
        divineShield: kw.has('DIVINE_SHIELD'), taunt: kw.has('TAUNT'),
        windfury: kw.has('WINDFURY'), megaWindfury: kw.has('MEGA_WINDFURY'),
        poisonous: kw.has('POISONOUS'), venomous: kw.has('VENOMOUS'),
    } as Partial<Minion>
}

// Avenge
function runAvenge(fight: Fight, side: Side): void {
    for (const m of [...side.board]) {
        const def = AVENGE[m.cardId]
        if (!def) {
            continue
        }
        const n = m.scriptData?.[0] || def.n
        m.avengeCount = (m.avengeCount ?? 0) + 1
        if (m.avengeCount < n) {
            continue
        }
        m.avengeCount = 0
        def.run(m, makeCtx(fight, side, side.board.indexOf(m)))
    }
}

function onFriendlyReborn(side: Side, back: CombatMinion): void {
    for (const m of side.board) {
        if (BARRIER_BANSHEE.has(m.cardId)) {
            const k = m.golden ? 2 : 1
            const [a, h] = m.scriptData && m.scriptData[0] > 0 ? m.scriptData : [2 * k, 2 * k]
            m.divineShield = true
            m.attack += a
            m.health += h
        }
        const k = SNAZZY_PHANTOM[m.cardId]
        if (k) {
            const undead = side.board.filter(u => isRace(u, 'UNDEAD'))
            const t = undead[undead.length - 1]
            if (t) {
                t.attack += back.attack * k; t.health += back.attack * k
            }
        }
    }
}

function diremuckOnSpace(fight: Fight, side: Side): void {
    if (!side.hand || !side.fullAtStart) {
        return
    }
    for (const m of [...side.board]) {
        const k = DIREMUCK[m.cardId]
        if (!k || m.used) {
            continue
        }
        m.used = true
        for (let i = 0; i < k; i++) {
            const murlocs = side.hand.filter(h => isRace(h, 'MURLOC'))
            if (murlocs.length === 0) {
                return
            }
            const best = murlocs.reduce((b, h) => h.attack > b.attack ? h : b)
            if (!insertAt(fight, side, side.board.indexOf(m) + 1, { ...best })) {
                return
            }
            side.hand.splice(side.hand.indexOf(best), 1)
        }
    }
}

function awakenCThun(fight: Fight, side: Side, god: CombatMinion): void {
    const k = CTHUN_SPLIT[god.cardId]
    const others = side.board.filter(m => m !== god)
    if (!k || others.length === 0) {
        return
    }
    for (const [stat, total] of [['attack', god.attack * k], ['health', god.health * k]] as const) {
        const each = Math.floor(total / others.length)
        for (const m of others) {
            m[stat] += each
        }
        const rest = [...others]
        for (let r = total - each * others.length; r > 0; r--) {
            const t = pick(fight.rng, rest)
            t[stat] += 1
            rest.splice(rest.indexOf(t), 1)
        }
    }
}

function hasDeathrattle(m: CombatMinion): boolean {
    return !!DEATHRATTLES[m.cardId] || m.deathrattle || !!m.gained?.length || !!m.enchants?.some(id => ENCHANT_DEATHRATTLES[id])
}

function runDeathrattle(fight: Fight, side: Side, dead: CombatMinion, idx: number): void {
    onDeathrattleTriggered(side)
    const ctx = makeCtx(fight, side, idx)
    const handler = DEATHRATTLES[dead.cardId]
    const fromEnchants = (dead.enchants ?? []).map(id => ENCHANT_DEATHRATTLES[id]).filter(h => !!h)
    if (handler) {
        handler(dead, ctx)
    } else if (dead.deathrattle && fromEnchants.length === 0 && !FISH_GAINS[dead.cardId]) {
        if (fight.rng() < 0.5) {
            const lvl = Math.max(1, dead.techLevel)
            insertAt(fight, side, idx, { name: 'ismeretlen DR token', attack: lvl, health: lvl, techLevel: 1, race: dead.race, beast: dead.beast })
        }
    }
    for (const h of fromEnchants) {
        h(dead, ctx)
    }
    for (const src of dead.gained ?? []) {
        runDeathrattle(fight, side, { ...src, gained: undefined }, idx)
    }
}

// Attakkkkk

function validTargets(board: CombatMinion[]): CombatMinion[] {
    const taunts = board.filter(m => m.taunt)
    return taunts.length > 0 ? taunts : board
}

function performSwing(fight: Fight, attackerSide: Side, attacker: CombatMinion, forcedTarget?: CombatMinion): void {
    const defenderSide = otherSide(fight, attackerSide)
    if (defenderSide.board.length === 0) {
        return
    }
    const target = forcedTarget && defenderSide.board.includes(forcedTarget) ? forcedTarget : pick(fight.rng, validTargets(defenderSide.board))
    beforeAttack(fight, attackerSide, attacker, target)
    if (target.health <= 0 || attacker.health <= 0 || !defenderSide.board.includes(target)) {
        processDeaths(fight)
        flushImmediate(fight)
        return
    }
    onAttacked(fight, defenderSide, target)
    const targetIdx = defenderSide.board.indexOf(target)
    const targetHealthBefore = target.health
    // kölcsönös sebzés
    const attackerPoison = attacker.poisonous || attacker.venomous
    const targetPoison = target.poisonous || target.venomous
    const hitTarget = dealDamage(target, attacker.attack, attackerPoison)
    const hitAttacker = dealDamage(attacker, target.attack, targetPoison)
    if (hitTarget && attacker.venomous) attacker.venomous = false
    if (hitAttacker && target.venomous) target.venomous = false
    if (hitTarget && target.health <= 0) target.killedBy = attacker
    if (hitAttacker && attacker.health <= 0) attacker.killedBy = target
    if (hitTarget) onDamageDealt(fight, attackerSide, attacker, defenderSide, target)
    if (hitAttacker) onDamageDealt(fight, defenderSide, target, attackerSide, attacker)
    if (hitTarget && attacker.attack >= 3 && takeSecret(defenderSide, 'TB_Bacon_Secrets_14')) attacker.health = 0
    if (hitAttacker && target.attack >= 3 && takeSecret(attackerSide, 'TB_Bacon_Secrets_14')) target.health = 0

    // cleave
    let kills = hitTarget && target.health <= 0 ? 1 : 0
    if (attacker.cleave) {
        for (const adjIdx of [targetIdx - 1, targetIdx + 1]) {
            const adj = defenderSide.board[adjIdx]
            if (adj && dealDamage(adj, attacker.attack, attackerPoison) && adj.health <= 0) {
                adj.killedBy = attacker; kills++
            }
        }
    }
    // Wildfire Elemental
    const excess = attacker.attack - targetHealthBefore
    const excessTargets = EXCESS_DAMAGE[attacker.cardId]
    if (excessTargets && hitTarget && target.health <= 0 && excess > 0) {
        const adjacent = [defenderSide.board[targetIdx - 1], defenderSide.board[targetIdx + 1]].filter(m => !!m)
        const hit = excessTargets >= adjacent.length ? adjacent : [pick(fight.rng, adjacent)]
        for (const adj of hit) {
            if (dealDamage(adj, excess, false) && adj.health <= 0) {
                adj.killedBy = attacker; kills++
            }
        }
    }
    //rokara
    if (attacker.health > 0) {
        for (let k = 0; k < kills; k++) {
            for (const e of attackerSide.effects) {
                e.def.onKill?.(attacker, e.api)
            }
        }
    }
    if (hitAttacker && attacker.health <= 0 && target.health > 0) {
        for (const e of defenderSide.effects) {
            e.def.onKill?.(target, e.api)
        }
    }
    processDeaths(fight)
    flushImmediate(fight)
}

// Sebzés-trigger
function onDamageDealt(fight: Fight, dealerSide: Side, dealer: CombatMinion, victimSide: Side, victim: CombatMinion): void {
    if (isRace(dealer, 'DEMON')) {
        for (const m of dealerSide.board) {
            if (m === dealer || !HELLCALLER.has(m.cardId)) {
                continue
            }
            const k = m.golden ? 2 : 1
            const [a, h] = m.scriptData && m.scriptData[0] > 0 ? m.scriptData : [k, 2 * k]
            m.attack += a
            m.health += h
        }
    }
    const k = WINTERFINNER[victim.cardId]
    const hand = victimSide.hand
    if (k && hand && hand.length > 0) {
        const i = Math.floor(fight.rng() * hand.length)
        hand[i] = { ...hand[i], attack: hand[i].attack + 2 * k, health: hand[i].health + k }
    }
}

// "It attacks immediately" sorrend kivuli atk
function flushImmediate(fight: Fight): void {
    if (fight.flushing) {
        return
    }
    fight.flushing = true
    let safety = 50
    while (fight.immediate.length > 0 && safety-- > 0) {
        const { side, minion } = fight.immediate.shift()!
        if (minion.health > 0 && side.board.includes(minion)) {
            performSwing(fight, side, minion)
        }
    }
    fight.immediate.length = 0
    fight.flushing = false
}

//titkok (Akazamzarak)

// kiveszi a titkot, ha van true = felfedve
function takeSecret(side: Side, id: string): boolean {
    const i = side.secrets.findIndex(s => s === id || s === `${id}b`)
    if (i === -1) {
        return false
    }
    side.secrets.splice(i, 1)
    return true
}
function takeSecretVariant(side: Side, id: string): 'base' | 'better' | null {
    const i = side.secrets.findIndex(s => s === id || s === `${id}b`)
    if (i === -1) {
        return null
    }
    const better = side.secrets[i].endsWith('b')
    side.secrets.splice(i, 1)
    return better ? 'better' : 'base'
}

//When one of your minions is attacked- sebz pre
function onAttacked(fight: Fight, side: Side, target: CombatMinion): void {
    if (side.secrets.length === 0) {
        return
    }
    const right = () => side.board.indexOf(target) + 1
    const venom = takeSecretVariant(side, 'TB_Bacon_Secrets_01')
    if (venom) insertAt(fight, side, right(), {
        cardId: 'BG_EX1_170',
        name: 'Emperor Cobra',
        attack: 2,
        health: 3,
        poisonous: true,
        reborn: venom === 'better',
        beast: true,
        techLevel: 1,
    })
    if (takeSecret(side, 'TB_Bacon_Secrets_02')) {
        for (let i = 0; i < 3; i++) {
            insertAt(fight, side, right(), { name: 'Snake', attack: 1, health: 1, beast: true, techLevel: 1 })
        }
    }
    if (takeSecret(side, 'TB_Bacon_Secrets_04')) {
        insertAt(fight, side, right(), { ...target, seq: undefined } as Partial<Minion>, true)
    }
    // Better Autodefense Matrix
    if (takeSecret(side, 'TB_Bacon_Secrets_07')) target.divineShield = true
    const pack = takeSecretVariant(side, 'TB_Bacon_Secrets_15')
    if (pack) {
        insertAt(fight, side, right(), pack === 'better'
            ? { ...target, seq: undefined } as Partial<Minion>
            : { ...target, seq: undefined, attack: 3, health: 3 } as Partial<Minion>, true)
    }
}

// "When a friendly minion dies"
function onFriendlyDeath(fight: Fight, side: Side, dead: CombatMinion, idx: number): void {
    side.deaths++
    if (side.secrets.length === 0) {
        return
    }
    if (takeSecret(side, 'TB_Bacon_Secrets_08') && side.board.length > 0) {
        const t = pick(fight.rng, side.board)
        t.attack += 3
        t.health += 2
    }
    const redemption = takeSecretVariant(side, 'TB_Bacon_Secrets_10')
    if (redemption) {
        insertAt(fight, side, idx, { ...dead, seq: undefined,
            health: redemption === 'better' ? Math.max(1, dead.maxHealth ?? 1) : 1 } as Partial<Minion>, true)
    }
    if (side.deaths === 2 && takeSecret(side, 'TB_Bacon_Secrets_11')) {
        insertAt(fight, side, idx, { ...dead, seq: undefined, health: Math.max(1, dead.maxHealth ?? 1) } as Partial<Minion>, true)
    }

    if (takeSecret(side, 'TB_Bacon_Secrets_05')) {
        const lvl = Math.max(1, dead.techLevel)
        insertAt(fight, side, idx, { name: 'Effigy minion', attack: lvl * 2, health: lvl * 2, techLevel: lvl })
    }
}

//támadás előtti effektek
function playGems(fight: Fight, side: Side, on: CombatMinion, count: number, depth = 0): void {
    if (count <= 0 || !side.board.includes(on)) {
        return
    }
    on.attack += side.bloodGem.attack * count
    on.health += side.bloodGem.health * count
    //Geomagus Roggug rajta playelt gem masra is rajatsza
    if (ROOGUG_IDS.has(on.cardId) && depth < 2) {
        const others = side.board.filter(m => m !== on)
        if (others.length > 0) {
            playGems(fight, side, pick(fight.rng, others), count, depth + 1)
        }
    }
}

function beforeAttack(fight: Fight, side: Side, attacker: CombatMinion, target: CombatMinion): void {
    const rally = RALLY[attacker.cardId]
    if (rally) {
        rally(attacker, {
            friends: side.board, target, rng: fight.rng, bloodGem: side.bloodGem,
            playGems: (on, count) => playGems(fight, side, on, count),
            summonRight: (self, m) => insertAt(fight, side, side.board.indexOf(self) + 1, m),
            hand: side.hand,
            spellBuff: side.spellBuff,
            enemies: otherSide(fight, side).board,
            addToHand: n => addToHand(side, n),
            buffDeity: (a, h) => buffDeity(side, a, h),
            attackWith: (m, t) => { performSwing(fight, side, m, t); afterFriendlyAttack(fight, side, m) },
        })
    }
    for (const m of [...side.board]) {
        const gems = TUSKER_GEMS[m.cardId]
        if (gems && m !== attacker) {
            playGems(fight, side, attacker, gems)
        }

        if (CAGE_GNAWER.has(m.cardId) && isBeast(attacker)) {
            const k = m.golden ? 2 : 1
            const [a, h] = m.scriptData && m.scriptData[0] > 0 ? m.scriptData : [2 * k, k]
            for (const b of side.board) {
                if (isBeast(b)) {
                    b.attack += a; b.health += h
                }
            }
        }
        // Roaring Recruiter: egy MÁSIK saját Dragon támadásakor az kap +X/+Y-t
        if (ROARING_RECRUITER.has(m.cardId) && m !== attacker && isRace(attacker, 'DRAGON')) {
            const k = m.golden ? 2 : 1
            const [a, h] = m.scriptData && m.scriptData[0] > 0 ? m.scriptData : [3 * k, k]
            attacker.attack += a
            attacker.health += h
        }
    }
    for (const e of side.effects) {
        e.def.onAttack?.(attacker, e.api)
    }
}

// A következő támadó kiválasztása: balról jobbra haladó pointer, körbefordul, 0 atk nem tamad
function nextAttacker(side: Side): CombatMinion | null {
    const n = side.board.length
    if (n === 0) {
        return null
    }
    if (side.nextIdx >= n) {
        side.nextIdx = 0
    }
    for (let step = 0; step < n; step++) {
        const idx = (side.nextIdx + step) % n
        const m = side.board[idx]
        if (m.attack > 0) {
            side.nextIdx = idx + 1
            return m
        }
    }
    return null
}

function performTurn(fight: Fight, side: Side): void {
    const attacker = nextAttacker(side)
    if (!attacker) {
        return
    }
    const swings = attacker.megaWindfury ? 4 : attacker.windfury ? 2 : 1
    for (let s = 0; s < swings; s++) {
        // ha a támadó közben meghalt vagy elfogyott az enemy akk gatyeszkoo
        if (attacker.health <= 0 || !side.board.includes(attacker)) {
            break
        }
        if (otherSide(fight, side).board.length === 0) {
            break
        }
        performSwing(fight, side, attacker)
        afterFriendlyAttack(fight, side, attacker)
    }
}

function afterFriendlyAttack(fight: Fight, side: Side, attacker: CombatMinion): void {
    for (const e of side.effects) e.def.afterAttack?.(attacker, e.api)
    afterAttackTriggers(fight, side, attacker)
    const gain = side.board.reduce((n, m) => n + (SCORPID_BONUS[m.cardId] ?? 0), 0)
    if (gain === 0) {
        return
    }
    side.beetleBonus.attack += gain
    side.beetleBonus.health += gain
    for (const m of side.board) {
        if (isBeetle(m)) {
            m.attack += gain; m.health += gain
        }
    }
}

function afterAttackTriggers(fight: Fight, side: Side, attacker: CombatMinion): void {
    const enemy = otherSide(fight, side)
    const dv = DEVOLITIONIST[attacker.cardId]
    if (dv && attacker.health > 0 && side.board.includes(attacker)) {
        for (let i = 0; i < dv && enemy.board.length > 0; i++) {
            const t = enemy.board.reduce((b, m) => m.health > b.health ? m : b)
            if (dealDamage(t, attacker.attack, false) && t.health <= 0) {
                t.killedBy = attacker
            }
            processDeaths(fight)
        }
    }
    if (isRallyMinion(attacker.cardId)) {
        for (const m of [...side.board]) {
            const k = DEATHSTRIDER[m.cardId]
            if (!k || !side.board.includes(m)) {
                continue
            }
            for (let i = 0; i < k; i++) {
                const idx = side.board.findIndex(hasDeathrattle)
                if (idx === -1) {
                    break
                }
                runDeathrattle(fight, side, side.board[idx], idx + 1)
                processDeaths(fight)
            }
        }
    }
    flushImmediate(fight)
}

//nem modellezett trinketek
const TRINKET_CHANCE = 0.35
const TRINKET_BOOST = 0.25

function applyTrinketUncertainty(side: Side, rng: Rng): void {
    for (let t = 0; t < side.unmodeledTrinkets; t++) {
        if (rng() >= TRINKET_CHANCE) {
            continue
        }
        for (const m of side.board) {
            m.attack += Math.max(1, Math.round(m.attack * TRINKET_BOOST))
            m.health += Math.max(1, Math.round(m.health * TRINKET_BOOST))
        }
    }
}

//egy teljes harc
export interface FightOutcome {
    result: 'win' | 'loss' | 'draw'
    damage: number // a vesztes hőse által elszenvedett sebzés
}

export function simulateFight(input: SimulationInput, rng: Rng): FightOutcome {
    const fight: Fight = {
        a: makeSide(input.mySide),
        b: makeSide(input.enemySide),
        rng, seq: 0, immediate: [], flushing: false,
    }
    fight.a.board.push(...input.myBoard.map(m => toCombatMinion(m, fight, fight.a)))
    fight.b.board.push(...input.enemyBoard.map(m => toCombatMinion(m, fight, fight.b)))
    attachEffects(fight, fight.a, input.mySide, input.turn)
    attachEffects(fight, fight.b, input.enemySide, input.turn)
    for (const side of [fight.a, fight.b]) {
        side.lobster = initialLobsterValue(side.board)
        side.fullAtStart = side.board.length >= BOARD_LIMIT
        side.beastAura.attack = side.board.reduce((n, m) => n + (HUMMING_BIRD[m.cardId] ?? 0), 0)
        applyTrinketUncertainty(side, rng)
    }
    // a több minionnal rendelkező fél kezd, döntetlennél random
    let current: Side =
        fight.a.board.length > fight.b.board.length ? fight.a :
        fight.b.board.length > fight.a.board.length ? fight.b :
        rng() < 0.5 ? fight.a : fight.b
    const pickStarter = () =>
        fight.a.board.length > fight.b.board.length ? fight.a :
        fight.b.board.length > fight.a.board.length ? fight.b :
        rng() < 0.5 ? fight.a : fight.b
    const wingmen = [fight.a, fight.b].filter(s => s.flags.has(ILLIDAN_WINGMEN))
    if (input.firstAttacker) {
        current = input.firstAttacker === 'my' ? fight.a : fight.b
    } else if (wingmen.length > 0) {
        for (const side of wingmen) {
            const ends = [...new Set([side.board[0], side.board[side.board.length - 1]])]
            for (const m of ends) {
                if (!m || m.health <= 0 || !side.board.includes(m) || m.attack <= 0) {
                    continue
                }
                if (otherSide(fight, side).board.length === 0) {
                    break
                }
                performSwing(fight, side, m)
                afterFriendlyAttack(fight, side, m)
            }
        }
        current = pickStarter()
    } else if (input.preAttack) {
        const side = input.preAttack.side === 'my' ? fight.a : fight.b
        const attacker = side.board[input.preAttack.index]
        if (attacker && otherSide(fight, side).board.length > 0) {
            performSwing(fight, side, attacker)
            afterFriendlyAttack(fight, side, attacker)
            current = pickStarter()
        }
    }

    let safety = 300
    while (fight.a.board.length > 0 && fight.b.board.length > 0 && safety-- > 0) {
        const canA = fight.a.board.some(m => m.attack > 0)
        const canB = fight.b.board.some(m => m.attack > 0)
        if (!canA && !canB) {
            break
        } // egyik fél sem tud támadni: patthelyzet = draw
        performTurn(fight, current)
        current = otherSide(fight, current)
    }
    // hero sebzés plafon: Turn 1-3: 5, 4-7: 10, 8+: 15, Top 4-től
    const cap = (d: number) => input.damageCap != null ? Math.min(d, input.damageCap) : d
    const aAlive = fight.a.board.length > 0
    const bAlive = fight.b.board.length > 0
    if (aAlive && !bAlive) {
        // a már kiesett ellenfél szelleme (HP <= 0) nem kap sebzést
        if (input.enemyHp <= 0) return {result: 'win', damage: 0}
        return { result: 'win', damage: cap(input.myTier + fight.a.board.reduce((s, m) => s + m.techLevel, 0)) }
    }
    if (bAlive && !aAlive) {
        return { result: 'loss', damage: cap(input.enemyTier + fight.b.board.reduce((s, m) => s + m.techLevel, 0)) }
    }
    return { result: 'draw', damage: 0 }
}

//Monte Carlo

// százalék egy tized (69,0 lol)
const pct = (n: number, total: number) => Math.round(n / total * 1000) / 10
export function runSimulation(input: SimulationInput): SimulationResult {
    const iterations = input.iterations ?? DEFAULT_ITERATIONS
    const rng = makeRng(input.seed)
    let wins = 0, losses = 0, draws = 0
    let dealtTotal = 0, takenTotal = 0
    let lethals = 0, deaths = 0
    let minDealt = Infinity, maxDealt = 0, minTaken = Infinity, maxTaken = 0

    for (let i = 0; i < iterations; i++) {
        const { result, damage } = simulateFight(input, rng)
        if (result === 'win') {
            wins++
            dealtTotal += damage
            if (damage < minDealt) {
                minDealt = damage
            }
            if (damage > maxDealt) {
                maxDealt = damage
            }
            if (input.enemyHp > 0 && damage >= input.enemyHp) {
                lethals++
            }
        } else if (result === 'loss') {
            losses++
            takenTotal += damage
            if (damage < minTaken) {
                minTaken = damage
            }
            if (damage > maxTaken) {
                maxTaken = damage
            }
            if (damage >= input.myHp) {
                deaths++
            }
        } else {
            draws++
        }
    }

    return {
        winChance: pct(wins, iterations),
        lossChance: pct(losses, iterations),
        drawChance: pct(draws, iterations),
        avgDamageDealt: wins > 0 ? Math.round(dealtTotal / wins) : 0,         // átlag winelt és loseolt meccsekre vetítve
        avgDamageTaken: losses > 0 ? Math.round(takenTotal / losses) : 0,
        minDamageDealt: wins > 0 ? minDealt : 0,
        maxDamageDealt: maxDealt,
        minDamageTaken: losses > 0 ? minTaken : 0,
        maxDamageTaken: maxTaken,
        lethalChance: pct(lethals, iterations),
        deathChance: pct(deaths, iterations),
        iterations,
    }
}
