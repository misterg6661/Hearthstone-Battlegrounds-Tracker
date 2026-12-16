import { useState, useEffect } from 'react'
import type { SessionRecap as Recap, GameRecord } from '../../../../shared/types'
import { MinionTile } from '../MinionTile/MinionTile'
import './SessionRecap.css'
const ordinal = (n: number) => n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`
function HeroArt({ cardId }: { cardId: string }) {
    const urls = [cardId, cardId.replace(/_SKIN_\w+$/, '')].filter((u, i, all) => all.indexOf(u) === i)
        .map(id => `https://art.hearthstonejson.com/v1/256x/${id}.jpg`)
    const [idx, setIdx] = useState(0)
    if (idx >= urls.length) {
        return <div className="sr-hero sr-hero--empty" />
    }
    return <img className="sr-hero" src={urls[idx]} alt="" onError={() => setIdx(idx + 1)} />
}

const ratingDelta = (g: GameRecord) => g.ratingBefore !== null && g.ratingAfter !== null ? g.ratingAfter - g.ratingBefore : null
// MMR-nyereség zöld, veszteség piros;
function outcomeClass(g: GameRecord): string {
    const d = ratingDelta(g)
    const good = d !== null ? d > 0 : g.placement > 0 && g.placement <= 4
    if (d === 0) {
        return ''
    }
    return good ? 'sr-good' : 'sr-bad'
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`)
function SessionRecap() {
    const [recap, setRecap] = useState<Recap | null>(null)
    const [scene, setScene] = useState<string | null>(null)
    const [hovered, setHovered] = useState<GameRecord | null>(null)
    const [collapsed, setCollapsed] = useState(false)

    useEffect(() => {
        window.electronAPI.onSessionRecap(setRecap)
        window.electronAPI.onSceneMode(setScene)
        window.electronAPI.getCurrentState().then(state => {
            if (state.recap) {
                setRecap(state.recap)
            }
            setScene(state.scene)
        })
    }, [])

    if (scene !== 'BACON' || !recap) {
        return null
    }
    if (recap.games.length === 0 && recap.startRating === null) {
        return null
    }
    const total = recap.startRating !== null && recap.currentRating !== null ? recap.currentRating - recap.startRating : null

    return (
        <div className="sr-panel"
             onMouseEnter={() => window.electronAPI.setIgnoreMouseEvents(false)}
             onMouseLeave={() => { setHovered(null); window.electronAPI.setIgnoreMouseEvents(true)}} >
            <div className="sr-header" onClick={() => setCollapsed(!collapsed)}>
                <span className="sr-title">Session</span>
                <span className="sr-count">{recap.totalGames} game{recap.totalGames === 1 ? '' : 's'} </span>
            </div>
            <div className="sr-mmr">
                <div className="sr-mmr-cell">
                    <span className="sr-label">Start</span>
                    <span className="sr-value">{recap.startRating ?? '–'}</span>
                </div>
                <div className="sr-mmr-cell">
                    <span className="sr-label">Current</span>
                    <span className="sr-value">{recap.currentRating ?? '–'}</span>
                </div>
                {total !== null && (<span className={`sr-total ${total > 0 ? 'sr-good' : total < 0 ? 'sr-bad' : ''}`}>{signed(total)} </span> )}
            </div>
            {!collapsed && recap.games.length > 0 && (
                <div className="sr-games">
                    {recap.games.map(g => {
                        const d = ratingDelta(g)
                        return (
                            <div key={g.endedAt} className={`sr-game ${hovered === g ? 'sr-game--active' : ''}`} onMouseEnter={() => setHovered(g)} >
                                <HeroArt cardId={g.heroCardId} />
                                <span className="sr-hero-name">{g.heroName} </span>
                                <span className={`sr-place ${outcomeClass(g)}`}>{g.placement > 0 ? ordinal(g.placement) : '?'} </span>
                                <span className={`sr-delta ${outcomeClass(g)}`}>{d !== null ? signed(d) : ''} </span>
                            </div>
                        )
                    })}
                </div>
            )}
            {hovered && !collapsed && (
                <div className="sr-board">
                    <div className="lb-header">
                        <span className="lb-name">{hovered.heroName}</span>
                        <span className="lb-hp">Final board · {ordinal(hovered.placement)}</span>
                    </div>
                    <div className="lb-tiles">
                        {hovered.board.length === 0 && <div className="lb-nofight">Empty board</div>}
                        {hovered.board.map((m, i) => <MinionTile key={i} m={m} />)}
                    </div>
                </div>
            )}
        </div>
    )
}
export default SessionRecap
