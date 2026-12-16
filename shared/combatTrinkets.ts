export const MODELED_TRINKETS = [
    'BG35_MagicItem_871', // Mama Bear Sticker
    'BG30_MagicItem_540', // Slamma Sticker
    'BG32_MagicItem_301', // Bassgill Portrait
    'BG30_MagicItem_886', // Reinforced Shield
    'BG35_MagicItem_701', // Fang Anklet
    'BG36_MagicItem_403', 'BG36_MagicItem_403t', // Hammer of Twilight
    'BG32_MagicItem_200', // All-Purpose Kibble
    'BG36_MagicItem_201', // Lionfish Portrait
    'BG32_MagicItem_363', // Faerie Dragon Scale
    'BG30_MagicItem_546', // Jar o' Gems
    'BG32_MagicItem_860', 'BG32_MagicItem_860t', // Beetle Band
    'BG30_MagicItem_437', // Staff of the Scourge
    'BG36_MagicItem_216', // Eternal Portrait (Greater)
    'BG36_MagicItem_205', // Deathwhisper Sticker
    'BG30_MagicItem_700', // Deathly Phylactery
    'BG36_MagicItem_416', // Evil Experiment
    'BG35_MagicItem_740', // Sky Golem Portrait (a kapott Deathrattle az enchantmentből)
    'BG30_MagicItem_952', // Jarred Frostling (ugyanígy)
    // "Your Undead have +X Attack": (SideExtras.undeadAttack)
    'BG30_MagicItem_989', 'BG30_MagicItem_989t', 'BG30_MagicItem_547', 'BG30_MagicItem_547t', 'BG32_MagicItem_276',
]

// Csak Start of Combat: a hatásuk (stat, kulcsszó) a snapshotban már benne van
const START_OF_COMBAT_ONLY = [
    'BG32_MagicItem_360', // Baleful Incense
    'BG30_MagicItem_995', // Bronze Timepiece
    'BG35_MagicItem_754', // Dramaloc Sticker
    'BG30_MagicItem_301', // Eternal Portrait (Lesser)
    'BG32_MagicItem_306', // Herald Sticker
    'BG30_MagicItem_902', // Holy Mallet
    'BG30_MagicItem_403', // Ironforge Anvil
    'BG36_MagicItem_213', // Lightfeather Sticker
    'BG36_MagicItem_361', // Myrmidon Sticker
    'BG35_MagicItem_711', // Protective Ring
    'BG30_MagicItem_310', // Rivendare Portrait
    'BGDUO_MagicItem_003', // Summoning Sphere
    'BG30_MagicItem_962', // Training Certificate
]

// Harcban váltanak ki, de csak kézbe adnak / a következő körre javítanak — vagy a boltban hatnak, és a hatásuk már a minionok tagjeiben van
const NO_COMBAT_OUTCOME = [
    'BG30_MagicItem_713', // Bleeding Heart
    'BG36_MagicItem_217', // Funeral Wreath
    'BG30_MagicItem_545', // Fridge Magnet
    'BG36_MagicItem_200', // Herding Horn
    'BG30_MagicItem_411', // Hoggy Bank
    'BG30_MagicItem_931', // Lucky Tabby
    'BG30_MagicItem_410', 'BG30_MagicItem_410t2', // Quilligraphy Set
    'BG30_MagicItem_917', // Rusty Trident
    'BG35_MagicItem_302', // Stormcoil Sticker
    'BG30_MagicItem_981', // The Eye of Dalaran
    'BG32_MagicItem_270t', // Wicked Tome
    'BG35_MagicItem_700', // Wildfeather Duster
    'BG36_MagicItem_362', // Cyclist Portrait
    'BG36_MagicItem_208', // Floating Candle Set
    'BG36_MagicItem_212', // Wolfhead Flail
]

// Harcra hat, de nincs modellezve:
export const HANDLED_TRINKETS = new Set<string>([...MODELED_TRINKETS, ...START_OF_COMBAT_ONLY, ...NO_COMBAT_OUTCOME])
