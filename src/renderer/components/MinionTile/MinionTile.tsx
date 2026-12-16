import { useState, useEffect } from 'react'
import type { OpponentMinion, BgCard } from '../../../../shared/types'
import '../LeaderboardHover/LeaderboardHover.css'

// a minion keret-rétegei
const Layer = ({ name }: { name: string }) => <img className="lb-layer" src={`./minion/${name}.png`} alt="" />
const hsjsonArt = (cardId: string) => `https://art.hearthstonejson.com/v1/256x/${cardId}.jpg`

// Portré-forrás
type TileSource = { url: string; art?: boolean }

// Sorban források > név fallback
function MinionTileArt({ sources, name }: { sources: TileSource[]; name: string }) {
    const key = sources.map(s => s.url).join('|')
    const [tried, setTried] = useState({ key, idx: 0 })
    const idx = tried.key === key ? tried.idx : 0

    if (idx >= sources.length) {
        return <span className="lb-tile-name">{name}</span>
    }
    const src = sources[idx]
    return (
        <img className={`lb-tile-img ${src.art ? '' : 'lb-tile-img--card'}`} src={src.url} alt={name} onError={() => setTried({ key, idx: idx + 1 })} />
    )
}

// (Blizzard API) képforrások csak1töltes
interface ArtData { cardsById: Map<number, BgCard>; minionArt: Record<number, string> }
let artPromise: Promise<ArtData> | null = null
const loadArtData = () => artPromise ??= window.electronAPI.getBgCards().then(r => ({
    cardsById: new Map(r.cards.map(c => [c.id, c])),
    minionArt: r.minionArt ?? {},
}))

function useArtData(): ArtData | null {
    const [data, setData] = useState<ArtData | null>(null)
    useEffect(() => { void loadArtData().then(setData) }, [])
    return data
}

function artCandidates(m: OpponentMinion, data: ArtData | null): TileSource[] {
    // elsőként a hsjson nyers artja (ovális portréhoz), a teljes kártyakép fallback
    const urls: TileSource[] = []
    if (m.cardId) {
        urls.push({ url: hsjsonArt(m.cardId), art: true })
        // arany minion: az arany nincs külön art, alap fallback
        const base = m.cardId.replace(/_G$/, '')
        if (base !== m.cardId) {
            urls.push({ url: hsjsonArt(base), art: true })
        }
    }
    if (m.dbfId !== undefined && data) {
        const fromApi = data.cardsById.get(m.dbfId)?.imageUrl
        if (fromApi) {
            urls.push({ url: fromApi })
        }
        const fromArt = data.minionArt[m.dbfId]
        if (fromArt) {
            urls.push({ url: fromArt })
        }
    }
    return urls
}

// az alap stat & ismeretlen fehér, a megnövelt zöld;
const statClass = (value: number, base: number | undefined) => base !== undefined && value > base ? 'buffed' : ''

export function MinionTile({ m }: { m: OpponentMinion }) {
    const data = useArtData()
    return (
        <div title={m.name} className="lb-tile"> {m.taunt && <Layer name={m.golden ? 'taunt_premium' : 'taunt'} />}
            <div className="lb-portrait"><MinionTileArt sources={artCandidates(m, data)} name={m.name} /> </div>
            <Layer name={m.golden ? 'border_premium' : 'border'} />
            {m.deathrattle && <Layer name="deathrattle" />}
            {m.poisonous && <Layer name="poisonous" />}
            {m.venomous && <Layer name="venomous" />}
            {m.reborn && <Layer name="reborn" />}
            {m.divineShield && <Layer name="divine-shield" />}
            <span className={`lb-stat lb-tile-atk ${statClass(m.attack, m.baseAttack)}`}>{m.attack}</span>
            <span className={`lb-stat lb-tile-hp ${statClass(m.health, m.baseHealth)}`}>{m.health}</span>
        </div>
    )
}
