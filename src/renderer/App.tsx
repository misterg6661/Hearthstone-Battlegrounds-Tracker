import { useState, useEffect } from 'react'
import './App.css';
import Overlay from './components/Overlay/Overlay'
import CardBrowser from './components/CardBrowser/CardBrowser'
import LeaderboardHover from './components/LeaderboardHover/LeaderboardHover'
import SessionRecap from './components/SessionRecap/SessionRecap'

function App() {
    //Csak futó meccsen latszik
    const [bgActive, setBgActive] = useState(false)
    const [gameOver, setGameOver] = useState(false)
    const [mounted, setMounted] = useState(false)

    useEffect(() => {
        window.electronAPI.onBgGameActive(() => { setBgActive(true); setMounted(true) })
        window.electronAPI.onGameStart(() => { setBgActive(false); setGameOver(false) })
        window.electronAPI.onCombatState(state => setGameOver(state.isGameOver))
        window.electronAPI.getCurrentState().then(state => { //menet közbeni start
            setGameOver(state.gameOver)
            if (state.bgGameActive) {
                setBgActive(true); setMounted(true)
            }
        })
    }, [])

    return (<>
            {mounted && (
                <div className="app" style={{ display: bgActive && !gameOver ? undefined : 'none' }}>
                    <Overlay />
                    <CardBrowser />
                    <LeaderboardHover />
                </div>
            )}
            {/*meccsen kívül-bg lobby-n belül */}
            <SessionRecap />
        </>
    )
}
export default App;
