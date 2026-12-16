import { describe, it, expect } from 'vitest'
import { runSimulation, simulateFight } from '../src/main/simulator'
import { makeRng } from '../src/main/simulator/rng'
import { DEATHRATTLES, type CombatMinion, type EffectCtx } from '../src/main/simulator/effects'
import type { Minion, SimulationInput } from '../shared/types'
// segéd: alap minion adott statokkal
function minion(overrides: Partial<Minion> = {}): Minion {
    return {
        cardId: '',
         name: 'teszt',
          attack: 1,
           health: 1,
            taunt: false,
             divineShield: false,
              cleave: false,
               poisonous: false,
                venomous: false,
                 reborn: false,
                  windfury: false,
                   megaWindfury: false,
                    deathrattle: false,
                     golden: false,
                      techLevel: 1,
                      ...overrides,
    }
}

function input(myBoard: Minion[], enemyBoard: Minion[], extra: Partial<SimulationInput> = {}): SimulationInput {
    return { myBoard, enemyBoard, myTier: 3, enemyTier: 3, myHp: 30, enemyHp: 30, iterations: 1000, seed: 42, ...extra }
}

describe('runSimulation', () => {
    it('üres ellenfél board = biztos win', () => {
        const r = runSimulation(input([minion()], []))
        expect(r.winChance).toBe(100)
        expect(r.lossChance).toBe(0)
    })

    it('mindkét board üres = draw', () => {
        const r = runSimulation(input([], []))
        expect(r.drawChance).toBe(100)
    })

    it('determinisztikus: azonos seed = azonos eredmény', () => {
        const boards = input(
            [minion({ attack: 3, health: 3 }), minion({ attack: 2, health: 5, taunt: true })],
            [minion({ attack: 4, health: 2 }), minion({ attack: 1, health: 8 })])
        const r1 = runSimulation(boards)
        const r2 = runSimulation(boards)
        expect(r1).toEqual(r2)
    })

    it('erős board nyer: nagy statok kis statok ellen', () => {
        const r = runSimulation(input(
            [minion({ attack: 10, health: 10 }), minion({ attack: 10, health: 10 })],
            [minion({ attack: 1, health: 1 })]))
        expect(r.winChance).toBe(100)
    })

    it('győzelem sebzése: tier + túlélők tier levelje', () => {
        // 1 db 10/10-es t5 minion vs 1/1 -> mindig win, damage = myTier(3) + 5 = 8
        const r = runSimulation(input(
            [minion({ attack: 10, health: 10, techLevel: 5 })], //techLevel = tavern tier
            [minion({ attack: 1, health: 1 })]))
        expect(r.avgDamageDealt).toBe(8)
    })

    it('lethal chance: ha a sebzés >= enemyHp', () => {
        const r = runSimulation(input(
            [minion({ attack: 10, health: 10, techLevel: 5 })],
            [minion({ attack: 1, health: 1 })], { enemyHp: 8 }))
        expect(r.lethalChance).toBe(100)
    })

    it('lethal chance: már kiesett ellenfél (HP <= 0) ellen nincs', () => {
        const r = runSimulation(input(
            [minion({ attack: 10, health: 10, techLevel: 5 })],
            [minion({ attack: 1, health: 1 })], { enemyHp: 0 }))
        expect(r.winChance).toBe(100)
        expect(r.lethalChance).toBe(0)
        expect(r.maxDamageDealt).toBe(0)
    })

    it('poisonous megöli a nagy miniont is', () => {
        // 1/1 poisonous vs 50/50: a poison öl, de a visszasebzés miatt meghal az 1/1
        // mindkét minion meghal -> draw
        const r = runSimulation(input(
            [minion({ attack: 1, health: 1, poisonous: true })],
            [minion({ attack: 50, health: 50 })]))
        expect(r.drawChance).toBe(100)
    })

    it('divine shield elnyeli az első találatot', () => {
        // 1/1 DS vs 1/1: a divine mindig nyer
        const r = runSimulation(input(
            [minion({ attack: 1, health: 1, divineShield: true })],
            [minion({ attack: 1, health: 1 })]))
        expect(r.winChance).toBe(100)
    })

    it('taunt kötelező célpont', () => {
        // ellenfél: 1 nagy taunt + 1 kicsi; mi: 1 közepes.
        // Ha nem lenne taunt, a kicsit is üthetnénk — taunttal mindig a 10/10-et ütjük és veszítünk
        const r = runSimulation(input(
            [minion({ attack: 3, health: 3 })],
            [minion({ attack: 10, health: 10, taunt: true }), minion({ attack: 1, health: 1 })]))
        expect(r.winChance).toBe(0)
    })

    it('deathrattle: Harmless Bonehead 2 skeletont idéz', () => {
        // Bonehead (1/1, DR: 2x 1/1 skeleton) vs 1/1 — a skeletonok miatt nyerünk
        const r = runSimulation(input(
            [minion({ cardId: 'BG28_300', attack: 1, health: 1, deathrattle: true })],
            [minion({ attack: 1, health: 1 })]))
        expect(r.winChance).toBeGreaterThan(90)
    })

    it('reborn: az alap lap tér vissza (buffok nélkül, az alap pajzzsal)', () => {
        // buffolt 50/1-es Bronze Warden (alap: 2/1 Divine Shield) vs 3/60: a visszatérő példány 2/1 pajzzsal — két ütés után elfogy, az ellenfél nyer.
        const warden = minion({ cardId: 'BGS_034', attack: 50, health: 1, reborn: true, base: { attack: 2, health: 1, keywords: ['DIVINE_SHIELD'] } })
        const r = runSimulation(input([warden], [minion({ attack: 3, health: 60 })]))
        expect(r.lossChance).toBe(100)
    })

    it('többrétegű pajzs: annyi ütést nyel el, ahány réteg', () => {
        // 1/1 háromrétegű DS-el vs 1/3: három hit-et bír ki, megöli az ellenfelet
        const r = runSimulation(input(
            [minion({ attack: 1, health: 1, divineShield: true, shieldLayers: 3 })],
            [minion({ attack: 1, health: 3 })]))
        expect(r.winChance).toBe(100)
    })

    it('reborn: 1 életponttal visszatér', () => {
        // 2/2 reborn vs 2/2: a reborn fél nyer (a visszatérő példány visszajön 1 hpval)
        const r = runSimulation(input(
            [minion({ attack: 2, health: 2, reborn: true })],
            [minion({ attack: 2, health: 2 })]))
        expect(r.winChance).toBe(100)
    })

    it('7-es board limit: deathrattle nem idéz 7 fölé', () => {
        const fullBoard = Array.from({ length: 7 }, () => minion({ cardId: 'BG30_125', attack: 3, health: 3, deathrattle: true })) // Cadaver Caretaker: 3 skeleton
        const rng = makeRng(1)
        const out = simulateFight(input(fullBoard, [minion({ attack: 50, health: 50 })]), rng)
        expect(['win', 'loss', 'draw']).toContain(out.result)
    })

    it('kölcsönös sebzés: a védekező visszasebez', () => {
        // 5/1 vs 1/5: mi ütünk (5 dmg öli), de a védekező 1-et visszasebez és a mi 1 hp-nk elfogy -> draw
        const r = runSimulation(input(
            [minion({ attack: 5, health: 1 })],
            [minion({ attack: 1, health: 5 })]))
        expect(r.drawChance).toBe(100)
    })

    it('windfury kétszer támad', () => {
        // 1/3 windfury vs 2 db 1/1: két atk mindkettő halott wf-nek 1 élete marad
        const r = runSimulation(input(
            [minion({ attack: 1, health: 3, windfury: true })],
            [minion({ attack: 1, health: 1 }), minion({ attack: 1, health: 1 })]))
        expect(r.winChance).toBe(100)
    })
})

/* - a visszajátszásban talált hibák regressziós tesztjei -  */
const noExtras = { deity: null, beetleBonus: { attack: 0, health: 0 } }

describe('Beetle bónusz', () => {
    // Buzzing Vermin 1/1 deathrattle-lel: az idézett Beetle 2/2 alap + bónusz
    const vermin = [minion({ cardId: 'BG31_803', attack: 1, health: 1, deathrattle: true })]
    const enemy = [minion({ attack: 5, health: 30 })]

    it('bónusz nélkül a 2/2 Beetle nem nyer', () => {expect(runSimulation(input(vermin, enemy)).winChance).toBe(0)})

    it('a BG31_808pe bónusza rákerül az idézett Beetle-re', () => {
        const r = runSimulation(input(vermin, enemy, {mySide: { ...noExtras, beetleBonus: { attack: 40, health: 40 } },}))
        expect(r.winChance).toBe(100)
    })
})

describe('Titus Rivendare', () => {
    it('a deathrattle extra alkalommal fut  több summon, jobb esély', () => {
        // Cadaver Caretaker: Summon three 1/1 Skeletons. titusal x2
        const caretaker = minion({ cardId: 'BG30_125', attack: 1, health: 1, deathrattle: true })
        const wall = [minion({ attack: 1, health: 6 })]
        const without = runSimulation(input([caretaker, minion({ attack: 0, health: 10 })], wall))
        const withTitus = runSimulation(input([caretaker, minion({ cardId: 'BG25_354', attack: 0, health: 10 })], wall))
        expect(withTitus.winChance).toBeGreaterThan(without.winChance)
    })
})

describe('Rally', () => {
    it('Bile Spitter: a támadásakor egy másik Murloc Venomoust kap', () => {
        // a 1/1-es Murloc a Venomous nélkül sosem ölné meg az 1/100-as falat
        const wall = [minion({ attack: 1, health: 100, taunt: true }), minion({ attack: 1, health: 100, taunt: true })]
        const murloc = minion({ attack: 1, health: 50, race: 'MURLOC' })
        const spitter = (cardId: string) => minion({ cardId, attack: 1, health: 50, venomous: true, race: 'MURLOC' })
        const without = runSimulation(input([spitter(''), murloc], wall))
        const withRally = runSimulation(input([spitter('BG33_318'), murloc], wall))
        expect(without.winChance).toBe(0)
        expect(withRally.winChance).toBeGreaterThan(90)
    })
})

describe('Blade Collector', () => {
    it('a célpont szomszédait is sebzi (cleave)', () => {
        const out = simulateFight(input(
            [minion({ cardId: 'BG26_817', attack: 5, health: 100 })],
            [minion({ attack: 0, health: 5 }), minion({ attack: 0, health: 5, taunt: true }), minion({ attack: 0, health: 5 })]),
            makeRng(1))
        expect(out.result).toBe('win')// egy támadás mindhármat megöli
    })
})


describe('nem modellezett trinketek', () => {
    it('a harcra ható trinket csökkenti a magabiztosságot', () => {
        const me = [minion({ attack: 10, health: 10 })]
        const enemy = [minion({ attack: 9, health: 9 })]
        const base = runSimulation(input(me, enemy))
        const withTrinket = runSimulation(input(me, enemy, { enemySide: { ...noExtras, unmodeledTrinkets: 1 } }))
        expect(base.winChance).toBe(100)
        expect(withTrinket.winChance).toBeLessThan(100)
    })
})

describe('titkok (Akazamzarak)', () => {
    it('Venomstrike Trap: poisunos snake forditja az esely', () => {
        const me = [minion({ cardId: 'BG29_611', attack: 1, health: 1, divineShield: true, deathrattle: true })]
        const enemy = [minion({ attack: 2, health: 3 })]
        const without = runSimulation(input(me, enemy))
        const withSecret = runSimulation(input(me, enemy, { mySide: { ...noExtras, secrets: ['TB_Bacon_Secrets_01'] } }))
        expect(without.drawChance).toBe(100)
        expect(withSecret.winChance).toBeGreaterThan(50)
    })

    it('Autodefense Matrix: attakolt minion ds kap', () => {
        const me = [minion({ attack: 1, health: 1 })]
        const enemy = [minion({ attack: 1, health: 2 })]
        const r = runSimulation(input(me, enemy, { mySide: { ...noExtras, secrets: ['TB_Bacon_Secrets_07'] } }))
        expect(r.lossChance).toBeLessThan(100)
    })
})

// Trinketek és hőserők
describe('trinketek és hőserők', () => {
    const trinket = (cardId: string, data: [number, number] = [0, 0]) =>
        ({ ...noExtras, trinkets: [cardId], trinketData: { [cardId]: data } })
    const heroPower = (cardId: string, data: [number, number] = [0, 0]) =>
        ({ ...noExtras, heroPowers: [{ cardId, data }] })
    const bonehead = () => minion({ cardId: 'BG28_300', deathrattle: true, race: 'UNDEAD' })

    it('Mama Bear Sticker: summonol beast kap +X/+X-et', () => {
        const me = [minion({ cardId: 'BG31_803', deathrattle: true, beast: true })]   // Buzzing Vermin -> Beetle
        const enemy = [minion({ attack: 3, health: 8 })]
        expect(runSimulation(input(me, enemy)).winChance).toBe(0)
        expect(runSimulation(input(me, enemy, { mySide: trinket('BG35_MagicItem_871', [6, 6]) })).winChance).toBe(100)
    })

    it('Jar o\' Gems: 2 attk utan blodgem q-re', () => {
        const me = [minion({ attack: 2, health: 5, race: 'QUILBOAR' }), minion({ attack: 2, health: 5, race: 'QUILBOAR' })]
        const enemy = [minion({ attack: 3, health: 12 })]
        const gems = { attack: 5, health: 5 }
        expect(runSimulation(input(me, enemy, { mySide: { ...noExtras, bloodGem: gems } })).winChance).toBe(0)
        expect(runSimulation(input(me, enemy, { mySide: { ...trinket('BG30_MagicItem_546', [2, 0]), bloodGem: gems } })).winChance).toBeGreaterThan(90)
    })

    it('Deathly Phylactery: elso deathrattel x2', () => {
        const me = [bonehead()]
        const enemy = [minion({ attack: 1, health: 3 })]
        expect(runSimulation(input(me, enemy)).winChance).toBe(0)
        expect(runSimulation(input(me, enemy, { mySide: trinket('BG30_MagicItem_700') })).winChance).toBe(100)
    })

    it('"Your Undead have +X Attack": harcban summonolt is kapja', () => {
        const me = [bonehead()]
        const enemy = [minion({ attack: 1, health: 10 })]
        expect(runSimulation(input(me, enemy)).winChance).toBe(0)
        expect(runSimulation(input(me, enemy, { mySide: { ...noExtras, undeadAttack: 10 } })).winChance).toBe(100)
    })


    it('Fish of N\'Zoth: lefutott deathrattelek megkapja', () => {
        const enemy = [minion({ attack: 3, health: 6 })]
        const board = (fishId: string) => [bonehead(), minion({ cardId: fishId, attack: 2, health: 2 })]
        expect(runSimulation(input(board(''), enemy)).winChance).toBe(0)
        expect(runSimulation(input(board('TB_BaconShop_HP_105t'), enemy)).winChance).toBeGreaterThan(50)
    })

    it('Greybough: harc alatt summonolt minion +1/+2-t és Tauntot kap', () => {
        const me = [minion({ attack: 3, health: 4 })]
        const enemy = [bonehead()]
        expect(runSimulation(input(me, enemy)).winChance).toBe(100)
        expect(runSimulation(input(me, enemy, { enemySide: heroPower('TB_BaconShop_HP_107') })).winChance).toBe(0)
    })

    it('Rokara: enemy kiiktatasanal a minion +1 Attackot kap', () => {
        const me = [minion({ attack: 2, health: 10 })]
        const enemy = [minion({ attack: 1, health: 2, taunt: true }), minion({ attack: 5, health: 3 })]
        expect(runSimulation(input(me, enemy)).winChance).toBe(0)
        expect(runSimulation(input(me, enemy, { mySide: heroPower('BG20_HERO_100p') })).winChance).toBe(100)
    })

    it('Drek\'Thar: ha van hely akkor legnagyobb sajat atk minion masolatot summonol turn 7 és up', () => {
        const me = [minion({ attack: 5, health: 11 })]
        const enemy = [minion({ attack: 5, health: 12 })]
        const run = (data: [number, number], turn?: number) =>
            runSimulation(input(me, enemy, { mySide: heroPower('BG22_HERO_002p', data), turn })).winChance
        expect(runSimulation(input(me, enemy)).winChance).toBe(0)
        expect(run([1, 0], 8)).toBe(100)
        expect(run([0, 0], 8)).toBe(0)
        expect(run([1, 0], 5)).toBe(0)   // "Unlocks on Turn 7"
    })

    it('Onyxia: Avenge (4) után summonol whelp ami attakoll instant', () => {
        const me = [minion(), minion(), minion(), minion()]
        const enemy = [minion({ attack: 2, health: 5 })]
        expect(runSimulation(input(me, enemy)).winChance).toBe(0)
        expect(runSimulation(input(me, enemy, { mySide: heroPower('BG22_HERO_305p', [5, 5]) })).winChance).toBe(100)
    })

    it('Illidan: 2 szelso minion azonnal tamad', () => {
        const me = [minion({ attack: 6, health: 6 })]
        const enemy = [minion({ attack: 6, health: 6 }), minion({ attack: 0, health: 1, taunt: true })]
        expect(runSimulation(input(me, enemy)).lossChance).toBe(100)
        expect(runSimulation(input(me, enemy, { mySide: heroPower('TB_BaconShop_HP_069') })).lossChance).toBe(0)
    })
})

describe('sárkányok és Wildfire Elemental', () => {
    const cm = (o: Partial<Minion>) => ({ ...minion(o), seq: 0 }) as CombatMinion

    it('Nadina the Red: 3 ds dragon minionnak', () => {
        const shielded = cm({ race: 'DRAGON', divineShield: true })
        const dragons = [1, 2, 3, 4].map(() => cm({ race: 'DRAGON' }))
        const other = cm({})
        const friends = [shielded, ...dragons, other]
        DEATHRATTLES['BGS_040'](cm({ cardId: 'BGS_040' }), { friends, enemies: [], rng: makeRng(3), deadIndex: 0,
            summon: () => {}, beetleBonus: { attack: 0, health: 0 }, lobster: { attack: 2, health: 1 } } as unknown as EffectCtx)
        expect(dragons.filter(m => m.divineShield)).toHaveLength(3)
        expect(other.divineShield).toBe(false)
    })
})

describe('combat minions (10-15)', () => {
    const cm = (o: Partial<Minion>) => ({ ...minion(o), seq: 0 }) as CombatMinion

    it('Leeroy the Reckless: meghal a minion amitol meghal deathrattle', () => {
        const enemy = [minion({ attack: 10, health: 20 })]
        expect(runSimulation(input([minion({ attack: 6, health: 2 })], enemy)).lossChance).toBe(100)
        const r = runSimulation(input([minion({ cardId: 'BG23_318', attack: 6, health: 2, deathrattle: true })], enemy))
        expect(r.drawChance).toBe(100)
    })

    it('Ship Master Eudora: +6/+6 deathrattle minionokra', () => {
        const enemy = [minion({ attack: 3, health: 8 })]
        const me = (cardId: string) => [minion({ cardId, attack: 2, health: 1, deathrattle: !!cardId }), minion()]
        expect(runSimulation(input(me(''), enemy)).winChance).toBe(0)
        expect(runSimulation(input(me('BG33_828'), enemy)).winChance).toBe(100)
    })

    it('Mummifier: deathrattel masik undead kap rebornt', () => {
        const undead = cm({ race: 'UNDEAD' })
        const other = cm({})
        DEATHRATTLES['BG28_309'](cm({ cardId: 'BG28_309' }), { friends: [undead, other], rng: makeRng(1) } as unknown as EffectCtx)
        expect(undead.reborn).toBe(true)
        expect(other.reborn).toBe(false)
    })
})
