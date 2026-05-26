import { useState, useEffect } from 'react'

interface SimulationResult {
    winChance: number
    lossChance: number
    drawChance: number
    avgDamage: number
}
function Overlay() {
    const [isOpen, setIsOpen] = useState(true)
    const [sim, setSim] = useState<SimulationResult |
        null>(null)

    useEffect(() => {
        window.electronAPI.onSimulationResult((data) => {setSim(data)
        })
    }, [])

    return (
        <div className="overlay">
            <div className={`combat-stats-wrapper ${isOpen ? '' : 'closed'}`}>
                <div className="combat-stats">

                    <div className="lethal-damage-own">
                          <span className="label">Lethaldmg</span>
                        <span className="value">–</span>
                    </div>
                    <div className="stat win">
                        <span className="label">Win</span>
                        <span className="value">{sim ? `${sim.winChance}%` : '–'}</span>
                    </div>
                    <div className="stat draw">
                        <span className="label">Draw</span>
                        <span className="value">{sim ? `${sim.drawChance}%` : '–'}</span>
                    </div>
                    <div className="stat loss">
                        <span className="label">Loss</span>
                        <span className="value">{sim ? `${sim.lossChance}%` : '–'}</span>
                    </div>

                    <div className="lethal-damage-enemy">
                        <span className="label">Lethaldmg</span>
                        <span className="value">–</span>
                    </div>
                </div>
            </div>
            <div className="combat-label" onClick={() =>
                setIsOpen(!isOpen)}
                 onMouseEnter={() => window.electronAPI.setIgnoreMouseEvents(false)}
                 onMouseLeave={() => window.electronAPI.setIgnoreMouseEvents(true)}
            >Combat
            </div>
        </div>
    )
}
export default Overlay