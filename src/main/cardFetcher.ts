import type {BgCard} from "../../shared/types";
import { BG_KEYWORD_IDS } from "../../shared/keywords";
import tiers from '../../shared/tiers.json';
import fs from 'fs';

const CLIENT_ID = 'ebf8c57f4f2640dba7278d4832e4742a';
const CLIENT_SECRET = 'hCG8I3OQogXRCJ1uxKgAOXkrmEpl6tR7';

async function getAccessToken(): Promise<string> {
    const response = await fetch('https://oauth.battle.net/token',{
        method: 'POST', headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': 'Basic ' + Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64')},
        body: 'grant_type=client_credentials'
    })
    const data = await response.json();
    return data.access_token;
}

async function fetchAllBgCards(token: string): Promise<any[]> {
    const headers = { 'Authorization': `Bearer ${token}` } //500 kartya / oldal végén egy tömbe rakjuk
    const baseUrl = 'https://eu.api.blizzard.com/hearthstone/cards?gameMode=battlegrounds&locale=en_US&pageSize=500'
    const first = await fetch(`${baseUrl}&page=1`, { headers })
    const firstData = await first.json()
    const pageCount = Math.ceil(firstData.cardCount / 500)
    const rest = await Promise.all(Array.from({ length: pageCount - 1 }, (_, i) =>
        fetch(`${baseUrl}&page=${i + 2}`, { headers }).then(r => r.json())))
    return [firstData, ...rest].flatMap(d => d.cards)
}

export async function fetchBgCards(): Promise<BgCard[]> {
    const token = await getAccessToken();
    const allCards = await fetchAllBgCards(token);

    const spellList = //json fajl kiiras spellekhez (debug celbol)
        allCards.filter((c: any) => [5, 40, 42].includes(c.cardTypeId)).map((c: any) => ({ id: c.id, name: c.name }))
    fs.writeFileSync('spell-list.json', JSON.stringify(spellList, null, 2))

    const minionList = //json fajl kiiras minionokhoz (debug celbol)
        allCards.filter((c: any) => c.cardTypeId === 4 && c.attack !== undefined).map((c: any) => ({ id: c.id, name: c.name }))
    fs.writeFileSync('minion-list.json', JSON.stringify(minionList, null, 2))

    const tieredIds = new Set(Object.keys(tiers as Record<string, number>).map(Number)) //tiers.jsonből,

    const minions = allCards.filter((card: any) => card.cardTypeId === 4 &&
        card.attack !== undefined && tieredIds.has(card.id)).map((card: any) => ({
        id: card.id,
        name: card.name,
        attack: card.attack ?? 0,
        health: card.health ?? 0,
        imageUrl: card.battlegrounds?.image || card.image || '',
        cropUrl: card.cropImage || card.battlegrounds?.imageGold || card.battlegrounds?.image || card.image || '', //kivagott kep a kártya keresohoz
        keywords: (card.keywordIds ?? []).map((id: number) => BG_KEYWORD_IDS[id]).filter(Boolean),
        tribe: card.minionTypeId?.toString() ?? 'none',
        tier: (tiers as Record<string, number>)[card.id.toString()],
        isSpell: false,
    }))


    const minionIds = new Set(minions.map(c => c.id))

    const spells = allCards.filter((card: any) => tieredIds.has(card.id) && !minionIds.has(card.id))
        .map((card: any) => ({
            id: card.id,
            name: card.name,
            attack: 0,
            health: 0,
            imageUrl: card.battlegrounds?.image || card.image || '',
            cropUrl: card.cropImage || card.battlegrounds?.image || card.image || '',
            keywords: (card.keywordIds ?? []).map((id: number) => BG_KEYWORD_IDS[id]).filter(Boolean),
            tribe: 'none',
            tier: (tiers as Record<string, number>)[card.id.toString()],
            isSpell: true,
        }))
    return [...minions, ...spells]
}