export const BG_KEYWORD_IDS: Record<number, string> = {
    1: 'Taunt',
    3: 'Divine Shield',
    6: 'Stealth',
    8: 'Battlecry',
    11: 'Windfury',
    12: 'Deathrattle',
    17: 'Immune',
    21: 'Discover',
    32: 'Poisonous',
    66: 'Magnetic',
    77: 'Mega-Windfury',
    78: 'Reborn',
    109: 'Blood Gem',
    198: 'Avenge',
    234: 'Spellcraft',
    261: 'Venomous',
    303: 'Buddy',
    319: 'Dark Gift',
    351: 'Kindred',
    360: 'Rally',
}


export function normalizeKeywordName(name: string): string {
    return name.replace(/\s*\(\+?X\)\s*$/, '').replace(/\s*\+X\s*$/, '')
}
