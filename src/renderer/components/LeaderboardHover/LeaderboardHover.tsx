import { useState, useEffect, useMemo, useRef } from 'react'
import type { OpponentInfo } from '../../../../shared/types'
import { MinionTile } from '../MinionTile/MinionTile'
import { DEFAULT_CALIB, loadCalib, saveCalib, slotAt, zoneRects, type LbCalib, type ScreenGeom } from './leaderboardZones'
import './LeaderboardHover.css'

const TIER_IMGS: Record<number, string> = {
    1: './tiers/tier1.png', 2: './tiers/tier2.png', 3: './tiers/tier3.png', 4: './tiers/tier4.png',
    5: './tiers/tier5.png', 6: './tiers/tier6.png', 7: './tiers/tier7.png',
}

function LeaderboardHover() {
    const [opponents, setOpponents] = useState<OpponentInfo[]>([])
    const [hoveredPlace, setHoveredPlace] = useState<number | null>(null)
    const [currentTurn, setCurrentTurn] = useState(0)
    const [gameLive, setGameLive] = useState(false)     // fut-e meccs:
    const [debugZones, setDebugZones] = useState(false) // kalibráló mód (gomb kapcsolja)
    const [calib, setCalib] = useState<LbCalib>(loadCalib)
    const calibRef = useRef(calib)
    const [geom, setGeom] = useState<ScreenGeom>(() => ({ screenWidth: window.innerWidth, screenHeight: window.innerHeight, offsetX: 0, offsetY: 0 }))
    const geomRef = useRef(geom)
    const [mousePos, setMousePos] = useState({ x: 0, y: 0 })
    const rafPending = useRef(false)

    useEffect(() => {
        window.electronAPI.onOpponentsUpdate(setOpponents)
        window.electronAPI.onCombatState((state) => {
            setCurrentTurn(state.turn)
            setGameLive(!state.isGameOver)  // az isGameOver nem áll vissza magától
        })

        window.electronAPI.onGameStart(() => {setOpponents([]); setHoveredPlace(null); setCurrentTurn(0); setGameLive(false)})  // hősválasztás / várakozás alatt még nincs hover: az első shop-kör kapcsolja be
        window.electronAPI.getScreenGeometry().then(g => setGeom({
            screenWidth: g.screenWidth, screenHeight: g.screenHeight, offsetX: g.offsetX, offsetY: g.offsetY,
        }))

        // a kártyaböngésző gombja kapcsolja
        const onDebugEvent = () => setDebugZones(d => !d)
        window.addEventListener('lb-debug-toggle', onDebugEvent)

        // menet közbeni indítás: az eddig felépült állapotot visszakérjük
        window.electronAPI.getCurrentState().then(state => {
            if (state.opponents.length > 0) {
                setOpponents(state.opponents)
            }
            if (state.turn >= 1) {
                setCurrentTurn(state.turn); setGameLive(!state.gameOver)
            }
        })

        // globális egérkövetés
        const onMove = (e: MouseEvent) => {
            if (rafPending.current) {return}
            rafPending.current = true
            const x = e.clientX, y = e.clientY
            requestAnimationFrame(() => {
                rafPending.current = false
                setHoveredPlace(slotAt(x, y, calibRef.current, geomRef.current))
                setMousePos({ x, y })
            })
        }
        window.addEventListener('mousemove', onMove)
        return () => {
            window.removeEventListener('mousemove', onMove)
            window.removeEventListener('lb-debug-toggle', onDebugEvent)
        }
    }, [])

    //  mindig a friss kalibráció
    useEffect(() => { calibRef.current = calib; saveCalib(calib) }, [calib])
    useEffect(() => { geomRef.current = geom }, [geom])

    function nudge(key: keyof LbCalib, delta: number) {
        setCalib(c => ({ ...c, [key]: Math.round((c[key] + delta) * 1000) / 1000 }))
    }

    // leaderboard hely -> ellenfél
    const byPlace = useMemo(() => {
        const map = new Map<number, OpponentInfo>()
        const placed = opponents.filter(o => o.leaderboardPlace > 0)
        if (placed.length > 0) {
            for (const o of placed) map.set(o.leaderboardPlace, o)
        } else {
            opponents.forEach((o, i) => map.set(i + 1, o))
        }
        return map
    }, [opponents])

    const hoveredOpp = hoveredPlace !== null ? byPlace.get(hoveredPlace) ?? null : null
    // az Overlay-nek jelezzük, hogy nyitva van-e a panel
    const panelOpen = hoveredOpp !== null
    useEffect(() => {
        window.dispatchEvent(new CustomEvent('lb-hover', { detail: { open: panelOpen } }))
    }, [panelOpen])

    // Nincs meccs: semmit nem mutatunk
    if ((opponents.length === 0 || !gameLive) && !debugZones) {
        return null
    }
    const turnsAgo = hoveredOpp && hoveredOpp.fought ? Math.max(0, currentTurn - hoveredOpp.lastSeenTurn) : 0
    return (
        <>
            {debugZones && (
                <>
                    {zoneRects(calib, geom).map((r, i) => (
                        <div key={i} className={`lb-debug-zone ${hoveredPlace === i + 1 ? 'active' : ''}`}
                             style={{ left: r.left, top: r.top, width: r.width, height: r.height }}>
                            {i + 1}
                        </div>
                    ))}
                    <div className="lb-calib-panel"
                         onMouseEnter={() => window.electronAPI.setIgnoreMouseEvents(false)}
                         onMouseLeave={() => window.electronAPI.setIgnoreMouseEvents(true)}>
                        <div className="lb-calib-title">Calibrate hover zones</div>
                        {([
                            ['top', 'Top', 0.003],
                            ['bottom', 'Bottom', 0.003],
                            ['left', 'Left', 0.005],
                            ['right', 'Right', 0.005],
                        ] as [keyof LbCalib, string, number][]).map(([key, label, step]) => (
                            <div key={key} className="lb-calib-row">
                                <span className="lb-calib-label">{label}</span>
                                <button onClick={() => nudge(key, -step)}>−</button>
                                <span className="lb-calib-value">{calib[key].toFixed(3)}</span>
                                <button onClick={() => nudge(key, step)}> + </button>
                            </div>
                        ))}
                        <div className="lb-calib-row">
                            <button className="lb-calib-reset" onClick={() => setCalib(DEFAULT_CALIB)}>Reset</button>
                            <span className="lb-calib-status">slot: {hoveredPlace ?? '–'} · mouse {mousePos.x},{mousePos.y}</span>
                        </div>
                        <div className="lb-calib-hint">
                            Line up <b>Top</b> with the top of the first portrait and<b> Bottom</b> with the bottom of the last one. The zone under the
                            cursor turns green. Saved automatically.
                        </div>
                    </div>
                </>
            )}
            {hoveredOpp && (
                <div className="lb-panel">
                    <div className="lb-header">
                        <span className="lb-name">{hoveredOpp.heroName}</span>
                        <span className="lb-hp">HP {hoveredOpp.health}{hoveredOpp.armor > 0 ? ` (+${hoveredOpp.armor})` : ''} · Tier {hoveredOpp.techLevel} </span>
                    </div>
                    <div className="lb-body">
                        <div className="lb-board-section">
                            {hoveredOpp.fought ? (
                                <>
                                    <div className="lb-tiles">
                                        {hoveredOpp.board.length === 0 && <div className="lb-nofight">Empty board</div>}
                                        {hoveredOpp.board.map((m, i) => <MinionTile key={i} m={m} /> )}
                                    </div>
                                    <div className="lb-ago">{turnsAgo === 0 ? 'this turn' : `${turnsAgo} turn(s) ago`} </div>
                                </>
                            ) : (
                                <div className="lb-nofight">You did not fight with this opponent!</div>
                            )}
                        </div>
                        {hoveredOpp.tierUps.length > 0 && (
                            <div className="lb-tierups">
                                <div className="lb-tierups-title">Tavern upgrades</div>
                                <div className="lb-tierups-grid">
                                    {hoveredOpp.tierUps.map(u => (
                                        <div key={u.tier} className="lb-tierup">
                                            <img src={TIER_IMGS[u.tier]} alt={`Tier ${u.tier}`} />
                                            <span>Turn {u.turn}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </>
    )
}
export default LeaderboardHover
