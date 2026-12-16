import { useState, useEffect, useRef } from 'react'
import type { SimulationResult, PlayerStats } from '../../../../shared/types'

const GOLD_BAR = {
    rightOfCenter: 0.302, // a pillek bal éle a képernyő
    topEdge: 0.896,       // a goldbar teteje
}
const PILL_GAP = 4

// sebzés tartomány "x–y" formában (ha nincs adat: –)
function dmgRange(min: number, max: number): string {
    if (max <= 0) {
        return '–'
    }
    return min === max ? `${min}` : `${min}–${max}`
}

// 10.9% egy tizedesjegy
function pct(value: number): string {
    return `${value.toFixed(1)}%`
}

function Overlay() {
    const [isOpen, setIsOpen] = useState(true)
    const [sim, setSim] = useState<SimulationResult | null>(null)
    const [stats, setStats] = useState<PlayerStats | null>(null)
    const [notice, setNotice] = useState<string | null>(null)
    const [suppressed, setSuppressed] = useState(false) // amíg az ellenfél-hover panel nyitva van
    const [live, setLive] = useState(false)
    const [geom, setGeom] = useState({screenWidth: window.innerWidth, screenHeight: window.innerHeight, offsetX: 0, offsetY: 0,})
    const prevPhase = useRef<'shop' | 'combat'>('shop')
    const [phase, setPhase] = useState<'shop' | 'combat'>('shop')

    useEffect(() => {
        window.electronAPI.onSimulationResult((data) => setSim(data))
        window.electronAPI.onPlayerStats((data) => setStats(data))
        window.electronAPI.onGameStart(() => { setSim(null); setStats(null) })
        window.electronAPI.onLogConfigWritten(() => setNotice('log.config written — restart Hearthstone!'))
        window.electronAPI.onLogsDirMissing(() => setNotice('Hearthstone logs folder not found — set logsDir in config.json'))

        // Harc kezdetén close shop elejen open
        window.electronAPI.onCombatState((state) => {
            setLive(!state.isGameOver)
            setPhase(state.phase)
            if (state.phase !== prevPhase.current) {
                prevPhase.current = state.phase
                setIsOpen(state.phase === 'shop')
            }
        })
        // új meccs: alapállapot(open)
        window.electronAPI.onGameStart(() => {prevPhase.current = 'shop'; setPhase('shop'); setIsOpen(true); setLive(true)})
        window.electronAPI.getCurrentState().then(state => {
            if (state.simulation) {
                setSim(state.simulation)
            }
            if (state.playerStats) {
                setStats(state.playerStats)
            }
            prevPhase.current = state.phase
            setPhase(state.phase)
            setIsOpen(state.phase === 'shop')
            setLive(state.bgGameActive && !state.gameOver)
        })

        window.electronAPI.getScreenGeometry().then(setGeom) //enemy hover nyitva fenti off
        const onLbHover = (e: Event) => setSuppressed((e as CustomEvent).detail?.open === true)
        window.addEventListener('lb-hover', onLbHover)
        return () => window.removeEventListener('lb-hover', onLbHover)
    }, [])

    // minden pill feltétele, hogy fusson meccs
    const hasBuff = live && stats !== null && (stats.shopBuffAttack > 0 || stats.shopBuffHealth > 0)
    //Blood Gem alap +1/+1 fölött
    const hasGem = live && stats !== null && (stats.bloodGemAttack > 1 || stats.bloodGemHealth > 1)
    // ha a spellek +1/+1 fölött
    const hasSpell = live && stats !== null && (stats.spellBuffAttack > 0 || stats.spellBuffHealth > 0)
    // extra g ha van
    const hasExtraGold = live && stats !== null && stats.extraGoldNextTurn > 0
    const hasFreeRefresh = live && stats !== null && stats.freeRefreshes > 0

    // harc közben a futó harc shopban utsó az első kör: "-"
    const which = phase === 'combat' ? 'current combat' : sim ? 'last combat' : null
    const handleLabel = which ? `${isOpen ? 'Hide' : 'Show'} ${which}` : 'Combat'

    return (
        <div className={`overlay ${suppressed ? 'suppressed' : ''}`}>
            <div className={`combat-stats-wrapper ${isOpen ? '' : 'closed'}`}>
                <div className="combat-stats">
                    <div className="stat green">
                        <span className="label">Dmg</span>
                        <span className="value">{sim ? dmgRange(sim.minDamageDealt, sim.maxDamageDealt) : '–'}</span>
                    </div>
                    <div className="stat green">
                        <span className="label">Lethal</span>
                        <span className="value">{sim ? pct(sim.lethalChance) : '–'}</span>
                    </div>
                    <div className="stat win">
                        <span className="label">Win</span>
                        <span className="value">{sim ? pct(sim.winChance) : '–'}</span>
                    </div>
                    <div className="stat draw">
                        <span className="label">Draw</span>
                        <span className="value">{sim ? pct(sim.drawChance) : '–'}</span>
                    </div>
                    <div className="stat loss">
                        <span className="label">Loss</span>
                        <span className="value">{sim ? pct(sim.lossChance) : '–'}</span>
                    </div>
                    <div className="stat red">
                        <span className="label">Lethal</span>
                        <span className="value">{sim ? pct(sim.deathChance) : '–'}</span>
                    </div>
                    <div className="stat red">
                        <span className="label">Dmg</span>
                        <span className="value">{sim ? dmgRange(sim.minDamageTaken, sim.maxDamageTaken) : '–'}</span>
                    </div>
                </div>
                {notice && (
                    <div className="overlay-notice" onClick={() => setNotice(null)}
                         onMouseEnter={() => window.electronAPI.setIgnoreMouseEvents(false)}
                         onMouseLeave={() => window.electronAPI.setIgnoreMouseEvents(true)} >{notice}
                    </div>
                )}
            </div>
            <div className="combat-label-row">
                <div className="combat-label" onClick={() => setIsOpen(!isOpen)}
                     onMouseEnter={() => window.electronAPI.setIgnoreMouseEvents(false)}
                     onMouseLeave={() => window.electronAPI.setIgnoreMouseEvents(true)} >{handleLabel}
                </div>
            </div>
            {/* minden infó külön dobozban a goldbar fölött */}
            {(hasExtraGold || hasFreeRefresh || hasBuff || hasGem || hasSpell) && stats && (
                <div className="info-pills" style={{
                    left: geom.screenWidth / 2 + geom.screenHeight * GOLD_BAR.rightOfCenter - geom.offsetX,
                    top: geom.screenHeight * GOLD_BAR.topEdge - geom.offsetY - PILL_GAP,
                    transform: 'translateY(-100%)',
                }}>
                    {hasExtraGold && (<div className="info-pill gold-line">+{stats.extraGoldNextTurn} gold next turn </div> )}
                    {hasFreeRefresh && (<div className="info-pill free-refresh">{stats.freeRefreshes} free refresh{stats.freeRefreshes > 1 ? 'es' : ''} </div> )}
                    {hasBuff && (<div className="info-pill shop-buff">Shop buff +{stats.shopBuffAttack}/+{stats.shopBuffHealth} </div> )}
                    {hasGem && (<div className="info-pill blood-gem">Blood Gem +{stats.bloodGemAttack}/+{stats.bloodGemHealth} </div> )}
                    {hasSpell && (<div className="info-pill spell-buff">Spell buff +{stats.spellBuffAttack}/+{stats.spellBuffHealth} </div> )}
                </div>
            )}
        </div>
    )
}
export default Overlay
