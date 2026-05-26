export interface Minion {
    attack: number
    health: number
    taunt: boolean
    divineShield: boolean
    cleave: boolean
    venomous: boolean
    poisonous: boolean
    reborn: boolean
    windfury: boolean
}

export interface SimulationResult {
    winChance: number
    lossChance: number
    drawChance: number
    avgDamage: number
}

export interface BgCard{
    id: number,
    name: string,
    attack: number,
    health: number,
    imageUrl: string,   // full kep
    cropUrl: string,    // cardbrowser csíkhoz kivagas
    keywords: string[],
    tribe: string,
    tier: number,
    isSpell: boolean,
}

export const TRIBE_NAMES: Record<string, string> = {
    11: "Undead",
    14: "Murloc",
    15: "Demon",
    17: "Mech",
    20: "Beast",
    23: "Pirate",
    24: "Dragon",
    26: "All",
    18: "Elemental",
    43: "Quilboar",
    92: "Naga",
    "none": "Neutral"
}