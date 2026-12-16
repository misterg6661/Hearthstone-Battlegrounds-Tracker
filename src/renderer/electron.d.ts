type SimulationResult = import('../../shared/types').SimulationResult
type PlayerStats = import('../../shared/types').PlayerStats
type OpponentInfo = import('../../shared/types').OpponentInfo
type CardFetchResult = import('../../shared/types').CardFetchResult
type LobbyInfo = import('../../shared/types').LobbyInfo
type SessionRecap = import('../../shared/types').SessionRecap
type CombatState = import('../main/logparser/boardState').CombatState
type CombatSnapshot = import('../main/logparser/entityTracker').CombatSnapshot
type TripleInfo = { cardId: string; name: string; count: number }
type AccuracyStats = { total: number; correct: number }
type ScreenGeometry = { screenWidth: number; screenHeight: number; offsetX: number; offsetY: number }
type AppState = {
    opponents: OpponentInfo[]
    lobby: LobbyInfo | null
    playerStats: PlayerStats | null
    simulation: SimulationResult | null
    accuracy: AccuracyStats
    triples: TripleInfo[]
    bgGameActive: boolean
    phase: 'shop' | 'combat'
    turn: number
    gameOver: boolean
    recap: SessionRecap | null
    scene: string | null
}

interface Window {
    electronAPI: {
        onSimulationResult: (callback: (data: SimulationResult) => void) => void
        onCombatState: (callback: (state: CombatState) => void) => void
        onCombatSnapshot: (callback: (snap: CombatSnapshot) => void) => void
        onPlayerStats: (callback: (stats: PlayerStats) => void) => void
        onOpponentsUpdate: (callback: (opponents: OpponentInfo[]) => void) => void
        onTriplesUpdate: (callback: (triples: TripleInfo[]) => void) => void
        onPredictionAccuracy: (callback: (stats: AccuracyStats) => void) => void
        onGameStart: (callback: () => void) => void
        onBgGameActive: (callback: () => void) => void
        onTier7Available: (callback: () => void) => void
        onLobbyInfo: (callback: (info: LobbyInfo) => void) => void
        onLogConfigWritten: (callback: () => void) => void
        onLogsDirMissing: (callback: () => void) => void
        onSessionRecap: (callback: (recap: SessionRecap) => void) => void
        onSceneMode: (callback: (scene: string | null) => void) => void
        setIgnoreMouseEvents: (ignore: boolean) => void
        getBgCards: () => Promise<CardFetchResult>
        getGoldenImage: (goldenDbfId: number) => Promise<string | null>
        getCurrentState: () => Promise<AppState>
        getScreenGeometry: () => Promise<ScreenGeometry>
    }
}
