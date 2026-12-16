import { contextBridge, ipcRenderer } from 'electron'
import type { SimulationResult, PlayerStats, OpponentInfo, CardFetchResult, LobbyInfo, SessionRecap } from '../../shared/types'
import type { CombatState } from './logparser/boardState'
import type { CombatSnapshot } from './logparser/entityTracker'

export interface TripleInfo { cardId: string; name: string; count: number }
export interface ScreenGeometry {
    screenWidth: number
    screenHeight: number
    offsetX: number
    offsetY: number
}
export interface AppState {
    opponents: OpponentInfo[]
    lobby: LobbyInfo | null
    playerStats: PlayerStats | null
    simulation: SimulationResult | null
    accuracy: { total: number; correct: number }
    triples: TripleInfo[]
    bgGameActive: boolean
    phase: 'shop' | 'combat'
    turn: number
    gameOver: boolean //mecs vég?
    recap: SessionRecap | null
    scene: string | null //null = nem fut
}
export interface AccuracyStats { total: number; correct: number }

contextBridge.exposeInMainWorld('electronAPI', {
    onSimulationResult: (callback: (data: SimulationResult) => void) => {
        ipcRenderer.on('simulation-result', (_event, data) => callback(data))
    },
    onCombatState: (callback: (state: CombatState) => void) => {
        ipcRenderer.on('combat-state', (_event, state) => callback(state))
    },
    onCombatSnapshot: (callback: (snap: CombatSnapshot) => void) => {
        ipcRenderer.on('combat-snapshot', (_event, snap) => callback(snap))
    },
    onPlayerStats: (callback: (stats: PlayerStats) => void) => {
        ipcRenderer.on('player-stats', (_event, stats) => callback(stats))
    },
    onOpponentsUpdate: (callback: (opponents: OpponentInfo[]) => void) => {
        ipcRenderer.on('opponents-update', (_event, opponents) => callback(opponents))
    },
    onTriplesUpdate: (callback: (triples: TripleInfo[]) => void) => {
        ipcRenderer.on('triples-update', (_event, triples) => callback(triples))
    },
    onPredictionAccuracy: (callback: (stats: AccuracyStats) => void) => {
        ipcRenderer.on('prediction-accuracy', (_event, stats) => callback(stats))
    },
    onGameStart: (callback: () => void) => {
        ipcRenderer.on('game-start', () => callback())
    },
    onBgGameActive: (callback: () => void) => {
        ipcRenderer.on('bg-game-active', () => callback())
    },
    onTier7Available: (callback: () => void) => {
        ipcRenderer.on('tier7-available', () => callback())
    },
    onLobbyInfo: (callback: (info: LobbyInfo) => void) => {
        ipcRenderer.on('lobby-info', (_event, info) => callback(info))
    },
    onLogConfigWritten: (callback: () => void) => {
        ipcRenderer.on('log-config-written', () => callback())
    },
    onLogsDirMissing: (callback: () => void) => {
        ipcRenderer.on('logs-dir-missing', () => callback())
    },
    onSessionRecap: (callback: (recap: SessionRecap) => void) => {
        ipcRenderer.on('session-recap', (_event, recap) => callback(recap))
    },
    onSceneMode: (callback: (scene: string | null) => void) => {
        ipcRenderer.on('scene-mode', (_event, scene) => callback(scene))
    },
    setIgnoreMouseEvents: (ignore: boolean) => ipcRenderer.send('set-ignore-mouse-events', ignore),
    getBgCards: (): Promise<CardFetchResult> => ipcRenderer.invoke('get-bg-cards'),
    getGoldenImage: (goldenDbfId: number): Promise<string | null> => ipcRenderer.invoke('get-golden-image', goldenDbfId),
    getCurrentState: (): Promise<AppState> => ipcRenderer.invoke('get-current-state'),
    getScreenGeometry: (): Promise<ScreenGeometry> => ipcRenderer.invoke('get-screen-geometry'),
})
