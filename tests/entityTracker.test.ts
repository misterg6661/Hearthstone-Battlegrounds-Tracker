import { describe, it, expect } from 'vitest'
import { EntityTracker, type TrackerEvent, type CombatSnapshot } from '../src/main/logparser/entityTracker'

const BTAG = 'teszt#1234'
const GS = 'D 14:00:00.0000000 GameState.DebugPrintPower() - '
const GSG = 'D 14:00:00.0000000 GameState.DebugPrintGame() - '

function makeGameLines(): string[] {
    return [
        GS + 'CREATE_GAME',
        GS + '    Player EntityID=8 PlayerID=3 GameAccountId=[hi=1 lo=2]',
        GS + '    Player EntityID=9 PlayerID=11 GameAccountId=[hi=0 lo=0]',
        GSG + 'PlayerID=3, PlayerName=' + BTAG,
        GSG + 'PlayerID=11, PlayerName=Ellenfél',
        // saját hős
        GS + 'FULL_ENTITY - Creating ID=100 CardID=BG30_HERO_304',
        GS + '    tag=CONTROLLER value=3',
        GS + '    tag=CARDTYPE value=HERO',
        GS + '    tag=HEALTH value=30',
        GS + '    tag=ARMOR value=5',
        GS + '    tag=ZONE value=PLAY',
        GS + '    tag=PLAYER_ID value=3',
        // ellenfél hős
        GS + 'FULL_ENTITY - Creating ID=101 CardID=BG22_HERO_007',
        GS + '    tag=CONTROLLER value=11',
        GS + '    tag=CARDTYPE value=HERO',
        GS + '    tag=HEALTH value=30',
        GS + '    tag=ZONE value=PLAY',
        GS + '    tag=PLAYER_ID value=5',
        // saját minion, buffal
        GS + 'FULL_ENTITY - Creating ID=200 CardID=BG28_300',
        GS + '    tag=CONTROLLER value=3',
        GS + '    tag=CARDTYPE value=MINION',
        GS + '    tag=ATK value=1',
        GS + '    tag=HEALTH value=1',
        GS + '    tag=ZONE value=PLAY',
        GS + '    tag=ZONE_POSITION value=1',
        GS + '    tag=TECH_LEVEL value=1',
        GS + 'TAG_CHANGE Entity=200 tag=ATK value=3 ',
        GS + 'TAG_CHANGE Entity=[entityName=Harmless Bonehead id=200 zone=PLAY zonePos=1 cardId=BG28_300 player=3] tag=TAUNT value=1 ',
        // player tagek
        GS + 'TAG_CHANGE Entity=' + BTAG + ' tag=PLAYER_TECH_LEVEL value=2 ',
        GS + 'TAG_CHANGE Entity=' + BTAG + ' tag=RESOURCES value=5 ',
        GS + 'TAG_CHANGE Entity=' + BTAG + ' tag=RESOURCES_USED value=3 ',
        GS + 'TAG_CHANGE Entity=100 tag=NEXT_OPPONENT_PLAYER_ID value=5 ',
    ]
}
function statsOf(tracker: EntityTracker) {
    tracker.invalidateCaches()
    const ev = tracker.onChunkEnd().find(e => e.type === 'PLAYER_STATS')
    if (!ev || ev.type !== 'PLAYER_STATS') throw new Error('nincs PLAYER_STATS esemény')
    return ev.stats
}

function makeCombatLines(): string[] {
    return [
        // combat turn indul
        GS + 'TAG_CHANGE Entity=GameEntity tag=TURN value=2 ',
        // ellenfél board megjelenik
        GS + 'FULL_ENTITY - Creating ID=300 CardID=BG35_801',
        GS + '    tag=CONTROLLER value=11',
        GS + '    tag=CARDTYPE value=MINION',
        GS + '    tag=ATK value=2',
        GS + '    tag=HEALTH value=3',
        GS + '    tag=DAMAGE value=1',
        GS + '    tag=ZONE value=PLAY',
        GS + '    tag=ZONE_POSITION value=1',
        GS + '    tag=TECH_LEVEL value=1',
        GS + '    tag=DIVINE_SHIELD value=1',
        // első támadás -> snapshot
        GS + 'BLOCK_START BlockType=ATTACK Entity=[entityName=X id=300 zone=PLAY zonePos=1 cardId=BG35_801 player=11] EffectCardId= EffectIndex=0 Target=0 SubOption=-1 ',
    ]
}

function collect(tracker: EntityTracker, lines: string[]): TrackerEvent[] {
    const out: TrackerEvent[] = []
    for (const l of lines) out.push(...tracker.processLine(l))
    return out
}

describe('EntityTracker', () => {
    it('felismeri a saját playerID-t és a meccs elejét', () => {
        const tracker = new EntityTracker(BTAG)
        const events = collect(tracker, makeGameLines())
        expect(events.some(e => e.type === 'GAME_START')).toBe(true)
    })

    it('GAME_START a CREATE_GAME sor idejét is olvassa', () => {
        const tracker = new EntityTracker(BTAG)
        const events = tracker.processLine('D 11:43:39.2469640 GameState.DebugPrintPower() - CREATE_GAME')
        expect(events).toEqual([{ type: 'GAME_START', logTime: '11:43:39.2469640' }])
    })

    it('Combat snapshotot készít az első támadásnál', () => {
        const tracker = new EntityTracker(BTAG)
        collect(tracker, makeGameLines())
        const events = collect(tracker, makeCombatLines())
        const snapEv = events.find(e => e.type === 'COMBAT_SNAPSHOT') as { type: 'COMBAT_SNAPSHOT'; snapshot: CombatSnapshot }
        expect(snapEv).toBeDefined()
        const s = snapEv.snapshot

        // saját board: a buffolt statok
        expect(s.myBoard).toHaveLength(1)
        expect(s.myBoard[0]).toMatchObject({ cardId: 'BG28_300', attack: 3, health: 1, taunt: true })

        // ellenfél board: HEALTH - DAMAGE = aktuális élet
        expect(s.enemyBoard).toHaveLength(1)
        expect(s.enemyBoard[0]).toMatchObject({ cardId: 'BG35_801', attack: 2, health: 2, divineShield: true })

        // hero adatok
        expect(s.myHp).toBe(35)          // 30 HP + 5 armor
        expect(s.myTier).toBe(2)
        expect(s.opponentPlayerId).toBe(5)
    })

    it('Jatekos statok: gold = RESOURCES - RESOURCES_USED', () => {
        const tracker = new EntityTracker(BTAG)
        collect(tracker, makeGameLines())
        const events = tracker.onChunkEnd()
        const statsEv = events.find(e => e.type === 'PLAYER_STATS')
        expect(statsEv).toBeDefined()
        expect(statsEv?.type === 'PLAYER_STATS' && statsEv.stats).toMatchObject({ health: 30, armor: 5, techLevel: 2, gold: 2 })
    })

    it('Az ellenfél boardja olvasás után > memóriába', () => {
        const tracker = new EntityTracker(BTAG)
        collect(tracker, makeGameLines())
        collect(tracker, makeCombatLines())

        //hover még rég state
        const before = tracker.getOpponents().find(o => o.playerId === 5)
        expect(before?.fought).toBe(false)
        expect(before?.board).toHaveLength(0)

        expect(tracker.commitPendingOpponent()).toBe(true)
        const after = tracker.getOpponents().find(o => o.playerId === 5)
        expect(after?.fought).toBe(true)
        expect(after?.board).toHaveLength(1)
        // kétszer nincs mit véglegesíteni
        expect(tracker.commitPendingOpponent()).toBe(false)
    })

    it('COMBAT_LOG_END a shopra váltáskor jön', () => {
        const tracker = new EntityTracker(BTAG)
        collect(tracker, makeGameLines())
        collect(tracker, makeCombatLines())
        const events = collect(tracker, [
            GS + 'BLOCK_START BlockType=ATTACK Entity=[entityName=X id=200 zone=PLAY zonePos=1 cardId=BG28_300 player=3] EffectCardId= EffectIndex=0 Target=0 SubOption=-1 ',
            GS + 'TAG_CHANGE Entity=101 tag=DAMAGE value=7 ',
            GS + 'TAG_CHANGE Entity=100 tag=DAMAGE value=4 ',
            // vissza a boltba
            GS + 'TAG_CHANGE Entity=GameEntity tag=TURN value=3 ',
        ])
        const end = events.find(e => e.type === 'COMBAT_LOG_END') as
            { type: 'COMBAT_LOG_END'; attackCount: number; damageDealt: number; damageTaken: number }
        expect(end).toBeDefined()
        expect(end.attackCount).toBe(2)
        expect(end.damageDealt).toBe(7)   // az ellenfél hőse 30 > 23
        expect(end.damageTaken).toBe(4)   // sajat 35 > 31
    })

    it('shop fázisban lévő ATK blokk nem számít harcba', () => {
        const tracker = new EntityTracker(BTAG)
        collect(tracker, makeGameLines())
        // shop fázisban is vannak ATK esemeny
        collect(tracker, [
            GS + 'BLOCK_START BlockType=ATTACK Entity=[entityName=X id=200 zone=PLAY zonePos=1 cardId=BG28_300 player=3] EffectCardId= EffectIndex=1 Target=0 SubOption=-1 ',
        ])
        collect(tracker, makeCombatLines())
        const events = collect(tracker, [GS + 'TAG_CHANGE Entity=GameEntity tag=TURN value=3 '])
        const end = events.find(e => e.type === 'COMBAT_LOG_END') as { attackCount: number }
        expect(end.attackCount).toBe(1)
    })

    it('ismeretlen sorokon nem dob exceptiont', () => {
        const tracker = new EntityTracker(BTAG)
        expect(() => {
            tracker.processLine('')
            tracker.processLine('teljesen random sor')
            tracker.processLine(GS + 'ISMERETLEN_ESEMÉNY - Valami=1')
            tracker.processLine(GS + 'TAG_CHANGE Entity=[törött bracket tag=X value=')
        }).not.toThrow()
    })

    // Heroic Broodmother: "SoC: Attack immediately"
    const broodmotherLines = (): string[] => [
        GS + 'TAG_CHANGE Entity=GameEntity tag=TURN value=2 ',
        GS + 'FULL_ENTITY - Creating ID=201 CardID=BG36_849',
        GS + '    tag=CONTROLLER value=3',
        GS + '    tag=CARDTYPE value=MINION',
        GS + '    tag=ATK value=5',
        GS + '    tag=HEALTH value=5',
        GS + '    tag=ZONE value=PLAY',
        GS + '    tag=ZONE_POSITION value=2',
        GS + '    tag=TECH_LEVEL value=5',
        ...makeCombatLines().slice(1, -1),
        GS + 'BLOCK_START BlockType=ATTACK Entity=[entityName=Heroic Broodmother id=201 zone=PLAY zonePos=2 cardId=BG36_849 player=3] EffectCardId= EffectIndex=0 Target=0 SubOption=-1 ',
        // a Broodmother UTÁNI SoC-buff
        GS + 'TAG_CHANGE Entity=200 tag=ATK value=10 ',
    ]

    it('Broodmother után a SoC-buffokkal', () => {
        const tracker = new EntityTracker(BTAG)
        collect(tracker, makeGameLines())
        expect(collect(tracker, broodmotherLines()).some(e => e.type === 'COMBAT_SNAPSHOT')).toBe(false)
        const events = collect(tracker, [
            GS + 'BLOCK_START BlockType=ATTACK Entity=[entityName=X id=200 zone=PLAY zonePos=1 cardId=BG28_300 player=3] EffectCardId= EffectIndex=0 Target=0 SubOption=-1 ',
        ])
        const snap = (events.find(e => e.type === 'COMBAT_SNAPSHOT') as { snapshot: CombatSnapshot }).snapshot
        expect(snap.myBoard[0]).toMatchObject({ cardId: 'BG28_300', attack: 10 })
        expect(snap.preAttack).toBeUndefined()
        expect(snap.firstAttacker).toBe('my')
    })


    // Kel'Thuzad
    it('szellem ellen  a mért sebzés 0', () => {
        const tracker = new EntityTracker(BTAG)
        collect(tracker, makeGameLines())
        collect(tracker, [GS + 'TAG_CHANGE Entity=101 tag=DAMAGE value=30 '])
        collect(tracker, makeCombatLines())
        const events = collect(tracker, [
            GS + 'TAG_CHANGE Entity=101 tag=DAMAGE value=34 ',
            GS + 'TAG_CHANGE Entity=GameEntity tag=TURN value=3 ',
        ])
        const end = events.find(e => e.type === 'COMBAT_LOG_END') as { damageDealt: number }
        expect(end.damageDealt).toBe(0)
    })

    // a reroll utáni lapokat refresh adja
    it('bolti ajánlatok: minden shop-kínálat (reroll is), spell, vásárlás; harc és sablon nem', () => {
        const tracker = new EntityTracker(BTAG)
        const card = (id: number, cardId: string, type: string, controller: number, zone: string, extra: string[] = []) => [
            GS + `FULL_ENTITY - Creating ID=${id} CardID=${cardId}`,
            GS + `    tag=CONTROLLER value=${controller}`,
            GS + `    tag=CARDTYPE value=${type}`,
            GS + '    tag=TECH_LEVEL value=1',
            ...extra.map(t => GS + '    ' + t),
            GS + `    tag=ZONE value=${zone}`,
        ]
        collect(tracker, [
            ...makeGameLines().slice(0, 5),
            GS + 'TAG_CHANGE Entity=GameEntity tag=TURN value=1 ',
            ...card(501, 'BG26_817', 'MINION', 11, 'PLAY'),
            ...card(502, 'BG28_504', 'BATTLEGROUND_SPELL', 3, 'SETASIDE'),  // saját sablonpéldány
            ...card(503, 'BG28_504', 'BATTLEGROUND_SPELL', 11, 'PLAY'),
            GS + 'TAG_CHANGE Entity=501 tag=CONTROLLER value=3 ',
            GS + 'TAG_CHANGE Entity=501 tag=ZONE value=HAND ',
            GS + 'TAG_CHANGE Entity=GameEntity tag=TURN value=2 ',
            ...card(505, 'BG36_506', 'MINION', 11, 'PLAY'),   // harci másolat az ellenfél oldalán
            GS + 'TAG_CHANGE Entity=GameEntity tag=TURN value=3 ',
            ...card(504, 'BG36_763_G', 'MINION', 11, 'SETASIDE', ['tag=PREMIUM value=1']),
            GS + 'TAG_CHANGE Entity=504 tag=ZONE value=PLAY ',
        ])
        expect(tracker.getShopOffers()).toEqual([
            { turn: 1, cardId: 'BG26_817', cardType: 'minion', tavernTier: 1, golden: false, bought: true },
            { turn: 1, cardId: 'BG28_504', cardType: 'spell', tavernTier: 1, golden: false, bought: false },
            { turn: 2, cardId: 'BG36_763_G', cardType: 'minion', tavernTier: 1, golden: true, bought: false },
        ])
        expect(tracker.getCombatCount()).toBe(1)
    })

    // a player entitás tagjei a bónuszt adják az alap +1/+1 lehet aszim +3/+1
    it('Blood Gem: alap +1/+1 playerr tagel', () => {
        const tracker = new EntityTracker(BTAG)
        collect(tracker, makeGameLines())
        // bónusz nélkül: alap
        let stats = statsOf(tracker)
        expect(stats.bloodGemAttack).toBe(1)
        expect(stats.bloodGemHealth).toBe(1)

        // csak az ATK+
        collect(tracker, [GS + 'TAG_CHANGE Entity=' + BTAG + ' tag=BACON_BLOODGEMBUFFATKVALUE value=1 ',])
        stats = statsOf(tracker)
        expect(stats.bloodGemAttack).toBe(2)
        expect(stats.bloodGemHealth).toBe(1)

        collect(tracker, [
            GS + 'TAG_CHANGE Entity=' + BTAG + ' tag=BACON_BLOODGEMBUFFATKVALUE value=4 ',
            GS + 'TAG_CHANGE Entity=' + BTAG + ' tag=BACON_BLOODGEMBUFFHEALTHVALUE value=5 ',
        ])
        stats = statsOf(tracker)
        expect(stats.bloodGemAttack).toBe(5)
        expect(stats.bloodGemHealth).toBe(6)
    })

    // a tag az ellenfelek entitásán is lathato
    it('Blood Gem: az ellenfélé nem szamit', () => {
        const tracker = new EntityTracker(BTAG)
        collect(tracker, makeGameLines())
        collect(tracker, [
            GS + 'TAG_CHANGE Entity=Ellenfél tag=BACON_BLOODGEMBUFFATKVALUE value=40 ',
            GS + 'TAG_CHANGE Entity=Ellenfél tag=BACON_BLOODGEMBUFFHEALTHVALUE value=40 ',
        ])
        const stats = statsOf(tracker)
        expect(stats.bloodGemAttack).toBe(1)
        expect(stats.bloodGemHealth).toBe(1)
    })

    // a Top 4-es damage cap off mindig kovi harcon valid
    it('a harc közben kikapcsolt sebzésplafon a következő harcra vonatkozik', () => {
        const tracker = new EntityTracker(BTAG)
        collect(tracker, [...makeGameLines(),
            GS + 'TAG_CHANGE Entity=GameEntity tag=BACON_COMBAT_DAMAGE_CAP value=15 '])
        const events = collect(tracker, [...makeCombatLines(),
            GS + 'TAG_CHANGE Entity=GameEntity tag=BACON_COMBAT_DAMAGE_CAP_ENABLED value=0 '])
        const snaps = events.filter(e => e.type === 'COMBAT_SNAPSHOT')
        expect(snaps).toHaveLength(1)
        expect(snaps[0].type === 'COMBAT_SNAPSHOT' && snaps[0].snapshot.damageCap).toBe(15)
    })

    // Tavern spell buff
    it('Spell buff aszimmetrikusan is', () => {
        const tracker = new EntityTracker(BTAG)
        collect(tracker, makeGameLines())
        // alapból nincs akkor nincs pill
        expect(statsOf(tracker).spellBuffAttack).toBe(0)
        expect(statsOf(tracker).spellBuffHealth).toBe(0)
        collect(tracker, [
            GS + 'TAG_CHANGE Entity=' + BTAG + ' tag=TAVERN_SPELL_ATTACK_INCREASE value=1 ',
            GS + 'TAG_CHANGE Entity=' + BTAG + ' tag=TAVERN_SPELL_HEALTH_INCREASE value=2 ',
        ])
        const stats = statsOf(tracker)
        expect(stats.spellBuffAttack).toBe(1)
        expect(stats.spellBuffHealth).toBe(2)
    })


    it('CREATE_GAME után 0 az állapot', () => {
        const tracker = new EntityTracker(BTAG)
        collect(tracker, makeGameLines())
        collect(tracker, makeCombatLines())
        const events = collect(tracker, [GS + 'CREATE_GAME'])
        expect(events.some(e => e.type === 'GAME_START')).toBe(true)
        // új játékban nincs player stats, amíg nem jön új player info
        const chunkEvents = tracker.onChunkEnd()
        expect(chunkEvents.find(e => e.type === 'PLAYER_STATS')).toBeUndefined()
    })
})
