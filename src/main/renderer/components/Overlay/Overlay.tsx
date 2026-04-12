import {useState} from 'react'

function Overlay() {
    const[isOpen, setIsOpen] = useState(true);

    return (
        <div className="overlay">
            <div className={`combat-stats-wrapper ${isOpen ? '' : 'closed'}`}>
                <div className="combat-stats">
                    <div className="lethal-damage-own">
                        <span className="label">Lethal dmg</span>
                        <span className="value">30%</span>
                    </div>
                    <div className="stat win">
                        <span className="label">Win</span>
                        <span className="value">60%</span>
                    </div>
                    <div className="stat draw">
                        <span className="label">Draw</span>
                        <span className="value">10%</span>
                    </div>
                    <div className="stat loss">
                        <span className="label">Loss</span>
                        <span className="value">30%</span>
                    </div>
                    <div className="lethal-damage-enemy">
                        <span className="label">Lethal dmg</span>
                        <span className="value">70%</span>
                    </div>
                </div>
            </div>
            <div className="combat-label" onClick={() => setIsOpen(!isOpen)}
                 onMouseEnter={() => window.electronAPI.setIgnoreMouseEvents(false)}
                 onMouseLeave={() => window.electronAPI.setIgnoreMouseEvents(true)}
            >
                Combat
            </div>
        </div>
    )
}
export default Overlay;