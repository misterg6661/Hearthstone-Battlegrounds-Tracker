export interface BgCard{
    id: number,
    name: string,
    attack: number,
    health: number,
    imageUrl: string,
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