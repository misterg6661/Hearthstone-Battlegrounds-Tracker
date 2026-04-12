import { useState, useEffect } from 'react'
import type { BgCard } from '../../../../shared/types'
import './CardBrowser.css'

function CardBrowser() {
    const [isOpen, setIsOpen] = useState(false)
    const [cards, setCards] = useState<BgCard[]>([])

    useEffect(() => {
        window.electronAPI.getBgCards().then(setCards)
    }, [])

    return (
        <div className={`card-browser-container ${isOpen ?
            'open' : ''}`}>
            <div
                className="card-browser-tab"
                onClick={() => setIsOpen(!isOpen)}
                onMouseEnter={() =>
                    window.electronAPI.setIgnoreMouseEvents(false)}
                onMouseLeave={() =>
                    window.electronAPI.setIgnoreMouseEvents(true)}
            >
                {isOpen ? '›' : '‹'}
            </div>
            <div
                className={`card-browser-panel ${isOpen ?
                    'open' : ''}`}
                onMouseEnter={() =>
                    window.electronAPI.setIgnoreMouseEvents(false)}
                onMouseLeave={() =>
                    window.electronAPI.setIgnoreMouseEvents(true)}
            >
                {cards.map(card => (
                    <div key={card.id}>{card.name}</div>
                ))}
            </div>
        </div>
    )
}

export default CardBrowser