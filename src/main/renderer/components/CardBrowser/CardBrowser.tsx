import { useState, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { TRIBE_NAMES, type BgCard } from '../../../../../shared/types'
import './CardBrowser.css'

const TIER_IMGS: Record<number, string> = {
    1: '/tiers/tier1.png',
    2: '/tiers/tier2.png',
    3: '/tiers/tier3.png',
    4: '/tiers/tier4.png',
    5: '/tiers/tier5.png',
    6: '/tiers/tier6.png',
    7: '/tiers/tier7.png', //tier kepek
}

function CardBrowser() {
    const [isOpen, setIsOpen] = useState(false) //panel open / closed
    const [cards, setCards] = useState<BgCard[]>([]) //blizzad apiből összes bg kartya
    const [selectedTier, setSelectedTier] = useState<number>(1) //tier szürő
    const [hovered, setHovered] = useState<{ url: string; y: number } | null>(null) //hover

    useEffect(() => {window.electronAPI.getBgCards().then(setCards) }, []) //kartya lekeres
    const grouped = useMemo(() => { //tribe szerint abc spellek a vegen
        const tiers = [selectedTier]
        return tiers.map(tier => {
            const tierCards = cards.filter(c => c.tier === tier)
            const spells = tierCards.filter(c => c.isSpell).sort((a, b) => a.name.localeCompare(b.name))
            const minions = tierCards.filter(c => !c.isSpell)

            const tribeMap = new Map<string, BgCard[]>()
            for (const card of minions) {
                const tribeName = TRIBE_NAMES[card.tribe] ?? card.tribe
                if (!tribeMap.has(tribeName)) {
                    tribeMap.set(tribeName, [])
                    tribeMap.get(tribeName)!.push(card)
                }
            }

            const tribeGroups = [...tribeMap.entries()]
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([tribeName, cards]) => ({
                    tribeName, cards: cards.sort((a, b) => a.name.localeCompare(b.name))
                }))
            return { tier, tribeGroups, spells }
        })}, [cards, selectedTier])

    return (
        <>
            <div className={`card-browser-container ${isOpen ? 'open' : ''}`}>
                <div className="card-browser-tab" /* panel open close */
                    onClick={() => setIsOpen(!isOpen)}
                    onMouseEnter={() => window.electronAPI.setIgnoreMouseEvents(false)}
                    onMouseLeave={() => window.electronAPI.setIgnoreMouseEvents(true)} >
                    {isOpen ? '->' : '<-'}
                </div>
                <div className={`card-browser-panel ${isOpen ? 'open' : ''}`}
                    onMouseEnter={() => window.electronAPI.setIgnoreMouseEvents(false)}
                    onMouseLeave={() => {window.electronAPI.setIgnoreMouseEvents(true); setHovered(null) }}>
                    <div className="tier-filter">{[1, 2, 3, 4, 5, 6, 7].map(t => (
                            <button key={t} className={`tier-btn ${selectedTier === t ? 'active' : ''}`} onClick={() => setSelectedTier(t)}>
                                <img src={TIER_IMGS[t]} alt={`Tier ${t}`} />
                            </button>
                        ))}
                    </div>
                    {grouped.map(group => (group.tribeGroups.length > 0 || group.spells.length > 0) && (<div key={group.tier} className="tier-section">
                            <div className="tier-header">Tavern Tier{group.tier} </div>
                            {group.tribeGroups.map(({ tribeName, cards }) => (<div key={tribeName}>
                                    <div className="tribe-header">{tribeName}</div>
                                    {cards.map(card => (<div key={card.id} className="card-row" style={{ backgroundImage: `url(${card.imageUrl})` }}
                                             onMouseEnter={(e) => { if (card.imageUrl) setHovered({ url: card.imageUrl, y: e.clientY }) }}
                                             onMouseLeave={() => setHovered(null)}>
                          <span className="card-name">{card.name}</span>
                                        </div>
                                    ))}
                                </div>
                            ))}
                            {group.spells.length > 0 && (
                                <div>
                                    <div className="tribe-header">Spell</div>{group.spells.map(card => (<div key={card.id} className="card-row" style={{ backgroundImage: `url(${card.imageUrl})` }}
                                             onMouseEnter={(e) => { if (card.imageUrl) setHovered({ url: card.imageUrl, y: e.clientY }) }}
                                             onMouseLeave={() => setHovered(null)}>
                          <span className="card-name">{card.name}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>
            {hovered && createPortal(<img src={hovered.url} className="card-hover-preview" style={{ top: hovered.y }}/> ,document.body )}
        </>
    )
}
export default CardBrowser
