// Közös típusok: a main process, a szimulátor és a renderer is innen importál.
// A szimulátorba kerülő minion; a statokban a buffok már benne vannak.
export interface Minion {
    cardId: string
    name: string
    attack: number
    health: number
    taunt: boolean
    divineShield: boolean
    shieldLayers?: number // 3 rétegű div shild
    cleave: boolean         // nincs rá tag a logban cardid alapjan
    venomous: boolean
    poisonous: boolean
    reborn: boolean
    windfury: boolean       // 2 támadás
    megaWindfury: boolean   // 4 támadás (nincs)
    deathrattle: boolean
    golden: boolean
    techLevel: number       // Tt
    wildcard?: boolean     //nem ismert effekt
    aberration?: boolean
    beast?: boolean
    scriptData?: [number, number]
    race?: string
    enchants?: string[]
    base?: BaseCard
}

export interface BaseCard {
    attack: number
    health: number
    keywords: string[]   //DIVINE_SHIELD, TAUNT, WINDFURY, ...
}

// Játékos-szintű, harcban ható állapot, ami nem a minionokon, hanem külön entitásokon van.
export interface SideExtras {
    deity: { remaining: number; attack: number; health: number; cardId?: string } | null
    beetleBonus: { attack: number; health: number }
    bloodGem?: { attack: number; health: number }
    spellBuff?: { attack: number; health: number }
    trinkets?: string[]
    unmodeledTrinkets?: number
    secrets?: string[]
    trinketData?: Record<string, [number, number]>
    heroPowers?: { cardId: string; data: [number, number] }[]
    undeadAttack?: number
    hand?: Minion[]
    deathrattlesTriggered?: number
}

// A szimuláció bemenete  a hero HP-k a lethal esélyjez
export interface SimulationInput {
    myBoard: Minion[]
    enemyBoard: Minion[]
    myTier: number
    enemyTier: number
    myHp: number
    enemyHp: number
    damageCap?: number | null
    mySide?: SideExtras
    enemySide?: SideExtras
    preAttack?: { side: 'my' | 'enemy'; index: number }
    firstAttacker?: 'my' | 'enemy'
    turn?: number
    iterations?: number
    seed?: number
}

export interface SimulationResult {
    winChance: number
    lossChance: number
    drawChance: number
    avgDamageDealt: number   // átlag sebzés winkor
    avgDamageTaken: number   // átlag kapott losekor
    minDamageDealt: number   // sebzés tartomány winkor
    maxDamageDealt: number
    minDamageTaken: number
    maxDamageTaken: number
    lethalChance: number     // esély, h enemy dead
    deathChance: number      //esely h dead legyunk
    iterations: number
}

// Saját játékos állapota az overlayhez
export interface PlayerStats {
    name: string
    health: number
    armor: number
    techLevel: number
    gold: number
    nextTurnGold: number
    extraGoldNextTurn: number // csak az alap feletti
    shopBuffAttack: number
    shopBuffHealth: number
    bloodGemAttack: number
    bloodGemHealth: number
    spellBuffAttack: number
    spellBuffHealth: number
    freeRefreshes: number
}

export interface OpponentMinion extends Minion {
    dbfId?: number
    baseAttack?: number
    baseHealth?: number
}

// utolsó ismert board (ha harcoltunk vele)
export interface OpponentInfo {
    playerId: number
    leaderboardPlace: number // pozíció
    heroCardId: string
    heroDbfId?: number       // hős art
    heroName: string
    health: number
    armor: number
    techLevel: number
    fought: boolean          // harcoltunk-e ellene
    board: OpponentMinion[]
    lastSeenTurn: number
    tierUps: { tier: number; turn: number }[]  // melyik körben lépett tiert
}

export interface HeroCard {
    dbfId: number
    name: string
    cropUrl: string
    imageUrl: string
}

export interface BgCard {
    id: number,
    name: string,
    attack: number,
    health: number,
    imageUrl: string,   // full kep
    cropUrl: string,    // cardbrowser csíkhoz kivagas
    goldenDbfId?: number,
    keywords: string[],
    tribes: string[],
    tier: number,
    isSpell: boolean,
    text?: string,
    unmodeledCombat?: boolean,
    duosOnly?: boolean,   // csak Duos módban elérhető
    solosOnly?: boolean,  // csak Solo módban elérhető
}

export interface LobbyInfo {
    tribes: string[]
    maxTechLevel: number  //6 / 7
    isDuos: boolean
}

// A kártyaletöltés eredménye
export interface CardFetchResult {
    cards: BgCard[]
    heroes: HeroCard[]
    minionArt: Record<number, string>
    combatTrinkets: number[]
    fromCache: boolean
    error: string | null
}

// minionTypeId
export const TRIBE_NAMES: Record<string, string> = {
    2: "Draenei",
    11: "Undead",
    14: "Murloc",
    15: "Demon",
    17: "Mech",
    18: "Elemental",
    20: "Beast",
    23: "Pirate",
    24: "Dragon",
    26: "All",
    43: "Quilboar",
    92: "Naga",
    126: "Aberration",
    "none": "Neutral"
}

export interface HeroOffer {
    heroCardId: string
    picked: boolean
    locked: boolean
}

export interface ShopOffer {
    turn: number             // a shop-kör sorszáma (1-től)
    cardId: string
    cardType: 'minion' | 'spell'
    tavernTier: number
    golden: boolean
    bought: boolean
}

export interface GameRecord {
    endedAt: string
    heroCardId: string
    heroName: string
    placement: number        // 1-8, 0 = ismeretlen
    // BG rating a meccs előtt / után null ha fail
    ratingBefore: number | null
    ratingAfter: number | null
    board: OpponentMinion[]
    gameId?: string
    startedAt?: string | null
    lobbyTribes?: string[]
    combatCount?: number
    gameBuild?: string | null
    heroOffers?: HeroOffer[]
    shopOffers?: ShopOffer[]
}

export interface SessionRecap {
    startRating: number | null   // a session első meccse előtti rating
    currentRating: number | null
    games: GameRecord[]
    totalGames: number
}
