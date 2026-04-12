import type {BgCard} from "../../shared/types";
import tiers from '../../shared/tiers.json';

const CLIENT_ID = 'ebf8c57f4f2640dba7278d4832e4742a';
const CLIENT_SECRET = 'hCG8I3OQogXRCJ1uxKgAOXkrmEpl6tR7';

async function getAccessToken(): Promise<string> {
    const response = await fetch('https://oauth.battle.net/token',{
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': 'Basic ' + Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64')
        },
        body: 'grant_type=client_credentials'
    })
    const data = await response.json();
    return data.access_token;
}

export async function fetchBgCards(): Promise<BgCard[]> {
    const token = await getAccessToken();
    const response = await fetch(
        'https://eu.api.blizzard.com/hearthstone/cards?gameMode=battlegrounds&locale=en_US&pageSize=500',
        {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        }
        )
    const data = await response.json();
    console.log(data.cards.map((c: any) => ({ name: c.name, typeId: c.cardTypeId, attack: c.attack })))
    return data.cards
        .filter((card: any) => card.cardTypeId === 4 &&
            card.attack !== undefined)
        .map((card: any) => ({
        id: card.id,
        name: card.name,
        attack: card.attack ?? 0,
        health: card.health ?? 0,
        imageUrl: card.image ?? '',
        tribe: card.minionTypeId?.toString() ?? 'none',
        tier: (tiers as Record<string, number>)[card.id.toString()] ?? 0,

    }))
}