import { ipcMain, screen } from 'electron'
import { fetchBgCards, fetchGoldenImage } from './cards/cardFetcher'
import { getOverlayWindow } from './overlayWindow'
import type { CombatState } from './logparser/boardState'
import type { CombatSnapshot } from './logparser/entityTracker'
import type { SimulationResult, OpponentInfo, LobbyInfo, PlayerStats, SessionRecap } from '../../shared/types'

export interface AppState {
    opponents: OpponentInfo[]
    lobby: LobbyInfo | null
    playerStats: PlayerStats | null
    simulation: SimulationResult | null
    accuracy: { total: number; correct: number }
    triples: { cardId: string; name: string; count: number }[]
    bgGameActive: boolean
    phase: 'shop' | 'combat'
    turn: number //0 amig nem volt shop kör
    gameOver: boolean
    recap: SessionRecap | null
    scene: string | null
}

const latestState: AppState = {
    opponents: [],
    lobby: null,
    playerStats: null,
    simulation: null,
    accuracy: { total: 0, correct: 0 },
    triples: [],
    bgGameActive: false,
    phase: 'shop',
    turn: 0,
    gameOver: false,
    recap: null,
    scene: null,
}

interface ChannelPayloads {
    'opponents-update': OpponentInfo[]
    'lobby-info': LobbyInfo
    'player-stats': PlayerStats
    'simulation-result': SimulationResult
    'prediction-accuracy': AppState['accuracy']
    'triples-update': AppState['triples']
    'bg-game-active': true
    'combat-state': CombatState
    'combat-snapshot': CombatSnapshot
    'game-start': null
    'tier7-available': null
    'log-config-written': null
    'logs-dir-missing': null
    'session-recap': SessionRecap
    'scene-mode': string | null
}
type Channel = keyof ChannelPayloads
type ChannelMessage = { [C in Channel]: { channel: C; payload: ChannelPayloads[C] } }[Channel]

function rememberState({ channel, payload }: ChannelMessage): void {
    switch (channel) {
        case 'opponents-update': latestState.opponents = payload; break
        case 'lobby-info': latestState.lobby = payload; break
        case 'player-stats': latestState.playerStats = payload; break
        case 'simulation-result': latestState.simulation = payload; break
        case 'prediction-accuracy': latestState.accuracy = payload; break
        case 'triples-update': latestState.triples = payload; break
        case 'bg-game-active': latestState.bgGameActive = true; break
        case 'session-recap': latestState.recap = payload; break
        case 'scene-mode': latestState.scene = payload; break
        case 'combat-state':
            latestState.phase = payload.phase
            latestState.turn = payload.turn
            latestState.gameOver = payload.isGameOver
            break
        case 'game-start':
            latestState.opponents = []; latestState.lobby = null
            latestState.playerStats = null; latestState.simulation = null
            latestState.triples = []
            latestState.gameOver = false
            latestState.bgGameActive = false
            latestState.turn = 0
            break
    }
}

//küldések ezen megy át
export function send<C extends Channel>(channel: C, payload: ChannelPayloads[C]): void {
    rememberState({ channel, payload } as ChannelMessage)
    getOverlayWindow()?.webContents.send(channel, payload)
}

export function registerIpcHandlers(): void {
    ipcMain.on('set-ignore-mouse-events', (_, ignore: boolean) => {
        getOverlayWindow()?.setIgnoreMouseEvents(ignore, { forward: true })
    })

    ipcMain.handle('get-screen-geometry', () => {
        const display = screen.getPrimaryDisplay()
        const win = getOverlayWindow()?.getBounds() ?? null
        return {
            screenWidth: display.bounds.width,
            screenHeight: display.bounds.height,
            offsetX: (win?.x ?? 0) - display.bounds.x,
            offsetY: (win?.y ?? 0) - display.bounds.y,
        }
    })

    ipcMain.handle('get-current-state', () => latestState)
    ipcMain.handle('get-bg-cards', () => fetchBgCards())
    ipcMain.handle('get-golden-image', (_event, goldenDbfId: number) => fetchGoldenImage(Number(goldenDbfId)))
}
