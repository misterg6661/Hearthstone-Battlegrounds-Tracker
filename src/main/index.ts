import {fetchBgCards} from './cardFetcher'
import { app, BrowserWindow , screen, ipcMain} from 'electron'
import path from 'path'
import { startLogParser } from './logparser/filewatcher'
import type { Minion, SimulationResult } from '../../shared/types'
let runSimulation: (a: Minion[], b: Minion[]) => SimulationResult
try {
    runSimulation = require('./simulator/index').runSimulation
} catch {
    runSimulation = () => ({ winChance: 0, lossChance: 0, drawChance: 0, avgDamage: 0 })
}
import { loadConfig } from './config'
import fs from 'fs'

let mainWindow: BrowserWindow

function createWindow() {
    const { width, height } = screen.getPrimaryDisplay().bounds;
    mainWindow = new BrowserWindow({
        width: width,
        height: height,
        x: 0,
        y: 0,
        transparent: true,
        frame: false,
        hasShadow: false,
        backgroundColor: '#00000000',
        skipTaskbar: true,
        type: 'panel',            //macos panel megjeleni minden felett (elm)
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
        }
    })
    //a játék fullscreen felett is megjelenik
    mainWindow.setAlwaysOnTop(true, 'screen-saver')
    mainWindow.setVisibleOnAllWorkspaces(true, {visibleOnFullScreen: true })
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.webContents.on('did-finish-load', () => {setTimeout(() => {mainWindow.setSimpleFullScreen(true)}, 1000)
    })
    //egér kattok jatekba menjenek át ne az overlay kapja el őket
    mainWindow.setIgnoreMouseEvents(true, { forward: true })
}

// IPC: figyeljuk az egeret pl hovernel
ipcMain.on('set-ignore-mouse-events', (_, ignore: boolean) => {mainWindow.setIgnoreMouseEvents(ignore, { forward: true })
})

// IPC: a renderer lekérheti a BG kártyalistát a Blizzard API-ról
ipcMain.handle('get-bg-cards', async () => {
    return await fetchBgCards()
})

// A HS minden indításkor új timestamped mappába veri bele a naplozos dolgait (macen ) (pl. Hearthstone_2026_04_24_.../Power.log)
// A legutólsot ABC szerint rendezve nezzuk timestamp miatt időrendi is
function getLatestLogPath(): string {
    const logsDir = '/Applications/Hearthstone/Logs'
    const dirs = fs.readdirSync(logsDir)
        .filter(d => d.startsWith('Hearthstone_'))
        .sort()
    const latest = dirs[dirs.length - 1]
    return path.join(logsDir, latest, 'Power.log')
}

let prevPhase: 'shop' | 'combat' = 'shop'

app.whenReady().then(async () => {
    createWindow()
    await fetchBgCards().catch(e => console.error('fetchBgCards error:', e))

    const logPath = getLatestLogPath()
    console.log('[LogParser] watching:', logPath)

    const config = loadConfig(logPath)
    if (!config.battleTag) {
        console.warn('[Config] BattleTag nem található!')
    }

    startLogParser(logPath, config.battleTag, (state) => {
        mainWindow.webContents.send('combat-state', state)

        if (state.phase === 'combat' && prevPhase === 'shop') {
            const myBoard = [
                { attack: 3, health: 5, taunt: false, divineShield: false, cleave: false, poisonous: false, venomous: false, reborn: false, windfury: false },
                { attack: 2, health: 4, taunt: true,  divineShield: false, cleave: false, poisonous: false, venomous: false, reborn: false, windfury: false },
            ]
            const enemyBoard = [
                { attack: 4, health: 3, taunt: false, divineShield: true,  cleave: false, poisonous: false, venomous: false, reborn: false, windfury: false },
                { attack: 1, health: 6, taunt: false, divineShield: false, cleave: false, poisonous: false, venomous: false, reborn: false, windfury: false },
            ]
            const result = runSimulation(myBoard, enemyBoard)
            mainWindow.webContents.send('simulation-result', result)
        }
        prevPhase = state.phase
    })

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow()
        }
    })
})
app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit()
    }
})