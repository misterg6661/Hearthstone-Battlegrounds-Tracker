import { useState, useEffect, useMemo, useRef, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { TRIBE_NAMES, type BgCard } from '../../../../shared/types'
import './CardBrowser.css'

const TIER_IMGS: Record<number, string> = {
    1: './tiers/tier1.png',
    2: './tiers/tier2.png',
    3: './tiers/tier3.png',
    4: './tiers/tier4.png',
    5: './tiers/tier5.png',
    6: './tiers/tier6.png',
    7: './tiers/tier7.png', //tier kepek
}

// A felső sáv ikonjai — inline SVG, hogy ne kelljen hozzájuk képanyag
function CardIcon() {
    return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="5" y="2.5" width="14" height="19" rx="2.5" />
            <path d="M12 7.5a3 3 0 1 0 3 3V8" strokeLinecap="round" />
        </svg>
    )
}

function FilterIcon() {
    return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
             strokeWidth="2" strokeLinecap="round">
            <line x1="4" y1="7" x2="20" y2="7" />
            <line x1="7" y1="12" x2="17" y2="12" />
            <line x1="10" y1="17" x2="14" y2="17" />
        </svg>
    )
}

function CardRow({ card, onHover, onLeave }: {
    card: BgCard
    onHover: (card: BgCard, y: number) => void
    onLeave: () => void
}) {
    return (
        <div className="card-row" onMouseEnter={(e) => { if (card.imageUrl) onHover(card, e.clientY) }} onMouseLeave={onLeave}>
            {card.cropUrl && <img className="card-row__art" src={card.cropUrl} alt="" />}
            <span className="card-name">{card.name}</span>
        </div>
    )
}

// --- Mechanikák ---
// A legtöbb mechanika keyword (card.keywords)
type Mechanic = { name: string; re?: RegExp }
const ALL_MECHANICS: Mechanic[] = [
    { name: 'Battlecry' },
    { name: 'Deathrattle' },
    { name: 'Avenge' },
    { name: 'Rally' },
    { name: 'Divine Shield' },
    { name: 'Taunt' },
    { name: 'End Of Turn', re: /at the end of (your|each) turn/i },
    { name: 'Start Of Combat', re: /start of combat/i },
    { name: 'Reborn' },
    { name: 'Choose One', re: /choose one/i },
    { name: 'Magnetic' },
    { name: 'Venomous' },
    { name: 'Activate', re: /\bactivate\b/i },
    { name: 'Lockbox', re: /lockbox/i },
    { name: 'Windfury' },
    { name: 'Poisonous' },
    { name: 'Discover' },
    { name: 'Spellcraft' },
    { name: 'Blood Gem' },
]

const MECHANIC_BY_NAME = new Map(ALL_MECHANICS.map(m => [m.name, m]))
function matchesMechanic(card: BgCard, name: string): boolean {
    if (card.keywords.includes(name)) {return true}
    const re = MECHANIC_BY_NAME.get(name)?.re
    return re ? re.test(card.text ?? '') : false
}

// --- kártya tipus ---
// A Neutral (törzs nélküli), a Spell és a Buddy (keyword) nem tribe-id, külön illesztés kell rájuk.
const TYPE_NEUTRAL = 'none'
const TYPE_SPELL = 'spell'
const TYPE_BUDDY = 'buddy'
const PSEUDO_TYPES = new Set([TYPE_NEUTRAL, TYPE_SPELL, TYPE_BUDDY])

// (Amalgam) nem választható: bármely kiválasztott tribe-ra illeszkedik
const ALL_TRIBES: { id: string; name: string }[] = Object.entries(TRIBE_NAMES)
    .filter(([id]) => id !== '26' && id !== 'none')
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))

function matchesCardType(card: BgCard, typeId: string): boolean {
    switch (typeId) {
        case TYPE_SPELL: return card.isSpell
        case TYPE_BUDDY: return card.keywords.includes('Buddy')
        case TYPE_NEUTRAL: return !card.isSpell && card.tribes.length === 0
        default: return !card.isSpell && (card.tribes.includes(typeId) || card.tribes.includes('26')) // az Amalgam bármely törzsre illeszkedik, a kettő-típusú minion mindkét törzsére
    }
}

const GOLDEN_HOVER_MS = 2500
const PREVIEW_MARGIN = 8   // px a képernyő szélétől

// stabil "nincs lobby" referencia
const NO_TRIBES: string[] = []

function CardBrowser() {
    const [isOpen, setIsOpen] = useState(false) //látszik-e a tier-sáv
    const [cards, setCards] = useState<BgCard[]>([]) //blizzad apiből összes bg kartya
    const [selectedTier, setSelectedTier] = useState<number | null>(null)  // melyik tier listája van lenyitva; null = egyik sem (a lista alapból zárva van)
    const [hovered, setHovered] = useState<{ url: string; y: number; goldenDbfId?: number } | null>(null) //hover
    const [goldenUrl, setGoldenUrl] = useState<string | null>(null) // az arany változat képe,  hover után jelenik meg a normál kártya bal oldalán
    const previewRef = useRef<HTMLDivElement>(null)

    function placePreview() {
        const el = previewRef.current
        if (!el || !hovered) {return}
        const h = el.getBoundingClientRect().height
        const top = hovered.y - h / 2
        el.style.top = `${Math.max(PREVIEW_MARGIN, Math.min(top, window.innerHeight - h - PREVIEW_MARGIN))}px`
    }

    useLayoutEffect(placePreview, [hovered, goldenUrl])
    const [selectedMechanics, setSelectedMechanics] = useState<string[]>([])
    const [selectedTypes, setSelectedTypes] = useState<string[]>([]) //card type szűrő (multi, VAGY logika)
    const [filterOpen, setFilterOpen] = useState(false) //szűrő panel lenyitva?
    const [lobby, setLobby] = useState<LobbyInfo | null>(null) //aktuális lobby: elérhető tribe-ok + max tier
    const [fetchError, setFetchError] = useState<string | null>(null)
    const [combat, setCombat] = useState<{ phase: 'shop' | 'combat'; turn: number; live: boolean }>({ phase: 'shop', turn: 1, live: false })
    // Az arany kép lekérése a hover elején indul
    const hoverKey = hovered ? `${hovered.url}|${hovered.goldenDbfId ?? ''}` : ''
    useEffect(() => {
        setGoldenUrl(null)
        const dbfId = hovered?.goldenDbfId
        if (!dbfId) {return}
        let cancelled = false
        const image = window.electronAPI.getGoldenImage(dbfId).catch(() => null)
        image.then(url => { if (url && !cancelled) new Image().src = url })   // előtöltés
        const timer = setTimeout(() => {image.then(url => { if (!cancelled) setGoldenUrl(url) })
        }, GOLDEN_HOVER_MS)
        return () => { cancelled = true; clearTimeout(timer) }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hoverKey])

    function toggleMechanic(name: string) {
        setSelectedMechanics(prev => prev.includes(name) ? prev.filter(k => k !== name) : [...prev, name])
    }
    function toggleType(id: string) {
        setSelectedTypes(prev => prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id])
    }
    function clearFilters() {
        setSelectedMechanics([])
        setSelectedTypes([])
    }
    useEffect(() => { //kartya lekeres
        window.electronAPI.getBgCards().then(result => {
            setCards(result.cards)
            setFetchError(result.error)
        })
        window.electronAPI.getCurrentState().then(state => {
            if (state.lobby) {setLobby(state.lobby)}
            setCombat(c => ({ ...c, phase: state.phase }))
        })

        window.electronAPI.onLobbyInfo(setLobby)
        window.electronAPI.onCombatState(s => setCombat({ phase: s.phase, turn: s.turn, live: !s.isGameOver }))
        window.electronAPI.onGameStart(() => {   // új meccs: minden szűrő nullázódik
            setLobby(null)
            setSelectedTypes([])
            setSelectedMechanics([])
            setSelectedTier(null)
            setFilterOpen(false)
            setCombat({ phase: 'shop', turn: 1, live: true })
        })
    }, [])

    // a tier 7 csak akkor létezik, ha a lobby max tavern szintje 7, de enelkul is lehet t7
    const tier7Available = (lobby?.maxTechLevel ?? 6) >= 7

    // ha eltűnik a tier 7, ne ragadjunk rajta
    useEffect(() => {
        if (!tier7Available && selectedTier === 7) {
            setSelectedTier(null)
        }
    }, [tier7Available, selectedTier])

    const visibleTiers = tier7Available ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 6]
    const lobbyTribes = lobby?.tribes ?? NO_TRIBES // a lobby 5 tribe-ja (üres, amíg nem tudjuk)
    const lobbyFilterActive = lobbyTribes.length > 0
    const visibleTypes = useMemo(() => {// a Card Types rácsban csak a lobby törzsei látszanak
        const tribes = lobbyFilterActive ? ALL_TRIBES.filter(t => lobbyTribes.includes(t.id)) : ALL_TRIBES
        return [
            ...tribes,
            { id: TYPE_NEUTRAL, name: 'Neutral' },
            { id: TYPE_SPELL, name: 'Spell' },
            { id: TYPE_BUDDY, name: 'Buddy' },
        ]
    }, [lobbyFilterActive, lobbyTribes])

    // A lobbyból kiesett szuresbol out
    const activeTypes = useMemo(() => lobbyFilterActive ? selectedTypes.filter(id => PSEUDO_TYPES.has(id) || lobbyTribes.includes(id)) : selectedTypes, [selectedTypes, lobbyFilterActive, lobbyTribes])
    const activeFilterCount = selectedMechanics.length + activeTypes.length    // hány szűrő aktív
    const selectedTribes = useMemo(() => activeTypes.filter(id => !PSEUDO_TYPES.has(id)), [activeTypes])  // a kiválasztott törzsek

    const grouped = useMemo(() => { //tribe szerint abc spellek a vegen
        if (selectedTier === null) {return []} //nincs lenyitva tier: nincs lista
        return [selectedTier].map(tier => {
            const tierCards = cards
                .filter(c => c.tier === tier)
                .filter(c => selectedMechanics.every(m => matchesMechanic(c, m)))
                .filter(c => activeTypes.length === 0 || activeTypes.some(t => matchesCardType(c, t)))
                .filter(c => !c.duosOnly)
                .filter(c => !lobbyFilterActive || c.isSpell || c.tribes.length === 0 || c.tribes.some(t => t === '26' || lobbyTribes.includes(t)))
            const spells = tierCards.filter(c => c.isSpell).sort((a, b) => a.name.localeCompare(b.name))
            const minions = tierCards.filter(c => !c.isSpell)

            // A kettő-típusú minion csak a releváns helyre menjen
            //törzs nélküliek a "Neutral"-ba.
            const headerTribes = selectedTribes.length > 0 ? selectedTribes : lobbyFilterActive ? lobbyTribes : null
            const tribeMap = new Map<string, BgCard[]>()
            for (const card of minions) {
                const shown = headerTribes ? card.tribes.filter(t => headerTribes.includes(t)) : card.tribes
                // ha egy törzse sem illeszkedik, marad
                const tribes = shown.length > 0 ? shown : card.tribes
                const names = tribes.length > 0 ? tribes.map(t => TRIBE_NAMES[t] ?? t) : ['Neutral']
                for (const tribeName of names) {
                    if (!tribeMap.has(tribeName)) tribeMap.set(tribeName, [])
                    tribeMap.get(tribeName)!.push(card)
                }
            }

            const tribeGroups = [...tribeMap.entries()]
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([tribeName, cards]) => ({
                    tribeName, cards: cards.sort((a, b) => a.name.localeCompare(b.name))
                }))
            return { tier, tribeGroups, spells }
        })}, [cards, selectedTier, selectedMechanics, activeTypes, selectedTribes, lobbyFilterActive, lobbyTribes])

    const listEmpty = grouped.length > 0 &&
        grouped.every(g => g.tribeGroups.length === 0 && g.spells.length === 0)

    // A szűrő panel és a tier-lista egyszer is open lehet
    function toggleFilter() {setFilterOpen(prev => !prev)}
    function pickTier(t: number) {setSelectedTier(prev => prev === t ? null : t)}

    function toggleBar() {
        const next = !isOpen
        setIsOpen(next)
        if (!next) { setSelectedTier(null); setFilterOpen(false) } //becsukáskor minden visszazár
    }

    return (
        <>
            {/* az egér-áteresztést a konténeren kapcsoljuk, így a lebegő szűrő panel is kattintható */}
            <div className="card-browser-container"
                 onMouseEnter={() => window.electronAPI.setIgnoreMouseEvents(false)}
                 onMouseLeave={() => { window.electronAPI.setIgnoreMouseEvents(true); setHovered(null) }}>

                <div className="cb-bar">
                    {combat.live && (<span className="cb-turn">{combat.phase === 'combat' ? 'Combat' : 'Turn'} {combat.turn}</span>)}
                    <button className={`cb-icon-btn ${isOpen ? 'active' : ''}`} title="Minion list" onClick={toggleBar}><CardIcon /></button>
                </div>

                {isOpen && (
                    <div className="cb-strip">
                        {/* szuro gomb */}
                        <button className={`cb-filter-btn ${filterOpen ? 'open' : ''} ${activeFilterCount > 0 ? 'has-active' : ''}`} title="Filter" onClick={toggleFilter}>
                            <FilterIcon />
                            {activeFilterCount > 0 && <span className="cb-filter-badge">{activeFilterCount}</span>}
                        </button>

                        {visibleTiers.map(t => (
                            <button key={t} className={`tier-btn ${selectedTier === t ? 'active' : ''}`} onClick={() => pickTier(t)}>
                                <img src={TIER_IMGS[t]} alt={`Tier ${t}`} />
                            </button>
                        ))}

                        {filterOpen && (
                            <div className={`cb-filter-panel ${selectedTier !== null ? 'beside-list' : ''}`}>
                                <div className="cb-filter-header">Card Types</div>
                                <div className="cb-type-grid">
                                    {visibleTypes.map(t => (
                                        <button key={t.id} className={`cb-type-btn ${selectedTypes.includes(t.id) ? 'active' : ''}`} onClick={() => toggleType(t.id)}>
                                            {t.name}
                                        </button>
                                    ))}
                                </div>
                                <div className="cb-filter-header">Mechanics</div>
                                <div className="cb-mech-list">
                                    {ALL_MECHANICS.map(m => (
                                        <button key={m.name} className={`cb-mech-btn ${selectedMechanics.includes(m.name) ? 'active' : ''}`} onClick={() => toggleMechanic(m.name)}>
                                            {m.name}
                                        </button>
                                    ))}
                                </div>
                                {activeFilterCount > 0 && (
                                    <button className="cb-clear" onClick={clearFilters}>clear filters</button>
                                )}
                                {/* a leaderboard hover-zónák kalibrálása */}
                                <button className="cb-calib" title="Calibrate opponent hover zones" onClick={() => window.dispatchEvent(new CustomEvent('lb-debug-toggle'))}>
                                    calibrate hover zones
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {isOpen && fetchError && (<div className="cb-fetch-error">Blizzard API error: {fetchError}{cards.length > 0 ? ' (cached list)' : ' — no card data'}</div>)}

                {selectedTier !== null && (
                    <div className={`card-browser-panel ${filterOpen ? 'solid' : ''}`} onMouseLeave={() => setHovered(null)}>
                        {listEmpty && <div className="cb-empty">No cards match the filters.</div>}
                        {grouped.map(group => (group.tribeGroups.length > 0 || group.spells.length > 0) && (<div key={group.tier} className="tier-section">
                                <div className="tier-header">Tavern Tier{group.tier} </div>
                                {group.tribeGroups.map(({ tribeName, cards }) => (<div key={tribeName}>
                                        <div className="tribe-header">{tribeName} </div>
                                        {cards.map(card => (
                                            <CardRow key={card.id} card={card} onHover={(c, y) =>
                                                setHovered({ url: c.imageUrl, y, goldenDbfId: c.goldenDbfId })} onLeave={() =>
                                                setHovered(null)} />
                                        ))}
                                    </div>

                                ))}
                                {group.spells.length > 0 && (
                                    <div>
                                        <div className="tribe-header">Spell</div>
                                        {group.spells.map(card => (
                                            <CardRow key={card.id} card={card} onHover={(c, y) =>
                                                setHovered({ url: c.imageUrl, y, goldenDbfId: c.goldenDbfId })} onLeave={() =>
                                                setHovered(null)} />
                                        ))}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
            {hovered && createPortal(
                <div className="card-hover-preview" ref={previewRef}>
                    {/* az arany a normál BAL oldalon */}
                    {goldenUrl && <img src={goldenUrl} alt="" onLoad={placePreview} />}
                    <img src={hovered.url} alt="" onLoad={placePreview} />
                </div>, document.body)}
        </>
    )
}
export default CardBrowser
