import { app, BrowserWindow } from 'electron'
import path from 'path'
import { createOverlayWindow } from './overlayWindow'
import { registerIpcHandlers, send } from './ipc'
import { createTray } from './tray'
import { loadCardData } from './cards/cardData'
import { startTracking, getCurrentLogPath, invalidateDerivedState } from './tracking'
import { shutdownSimulator } from './simulatorClient'
import { loadConfig, loadConfigWithBattleTag } from './config'
import { findLogsDir, getLatestPowerLog, ensureLogConfig } from './platform'
import { startLogArchiver } from './logArchiver'
import { startSessionRecap } from './sessionRecap'
import { startDbSync } from './dbSync'

const LOG_DIR_POLL_MS = 5000
const NOTICE_RESEND_MS = 3000

function sendNotice(channel: 'log-config-written' | 'logs-dir-missing'): void {
    send(channel, null)
    setTimeout(() => send(channel, null), NOTICE_RESEND_MS)
}

//legfrisseb hs mappa kell
function watchHearthstoneLogs(): void {
    let logsDir: string | null = null //inditaskor jon eltre addig keresuk beok
    let warned = false
    const startOrSwitch = () => {
        logsDir ??= findLogsDir(loadConfig().logsDir)
        if (!logsDir) {
            if (!warned) {
                warned = true
                console.warn('[LogParser] Hearthstone log mappa nem található! Állítsd be kézzel a config.json-ban (logsDir).')
                sendNotice('logs-dir-missing')
            }
            return
        }
        const latest = getLatestPowerLog(logsDir)
        if (latest && latest !== getCurrentLogPath()) {
            startTracking(latest, loadConfigWithBattleTag(latest).battleTag)
        }
    }
    startOrSwitch()
    setInterval(startOrSwitch, LOG_DIR_POLL_MS)
    // a HS a meccs után kiüríti a Power.logot: mentjuk kulon replayhoz
    startLogArchiver(path.join(app.getPath('userData'), 'replay', 'archive'), getCurrentLogPath)
}

// Egyszerre csak egy példány futhat
if (!app.requestSingleInstanceLock()) {
    app.quit()
} else {
    startApp()
}

function startApp(): void {
    registerIpcHandlers()

    app.whenReady().then(() => {
        createOverlayWindow()
        createTray()
        if (ensureLogConfig()) {
            sendNotice('log-config-written')
        }
        loadCardData(invalidateDerivedState)
        watchHearthstoneLogs()
        startSessionRecap(getCurrentLogPath)
        startDbSync()

        app.on('activate', () => {
            if (BrowserWindow.getAllWindows().length === 0) {
                createOverlayWindow()
            }
        })
    })

    app.on('window-all-closed', () => {
        shutdownSimulator()
        if (process.platform !== 'darwin') {
            app.quit()
        }
    })
}
