import { execFileSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path' // Platformfüggő logika one place: log útvonalak, log.config, overlay ablak opciók.
import { type BrowserWindow, type BrowserWindowConstructorOptions } from 'electron'

export const isMac = process.platform === 'darwin'
export const isWindows = process.platform === 'win32'

// A Hearthstone lehetséges kog-mappák
export function getLogsDirCandidates(): string[] {
    if (isMac) {
        return ['/Applications/Hearthstone/Logs']
    }
    if (isWindows) {
        const localAppData = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local')
        return [
            path.join(localAppData, 'Blizzard', 'Hearthstone', 'Logs'),
            path.join('C:', 'Program Files (x86)', 'Hearthstone', 'Logs'),
            path.join('C:', 'Program Files', 'Hearthstone', 'Logs'),
        ]
    }
    return []
}

// Megkeresi a létező logs mappát. kezzel megadott felulir
export function findLogsDir(configOverride?: string): string | null {
    const candidates = configOverride ? [configOverride, ...getLogsDirCandidates()] : getLogsDirCandidates()
    for (const dir of candidates) {
        try {
            if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
                return dir
            }
        } catch { /* jog hiba continue*/ }
    }
    return null
}

//start: mindig timestamped mappa
export function getLatestPowerLog(logsDir: string): string | null {
    try {
        const dirs = fs.readdirSync(logsDir).filter(d => d.startsWith('Hearthstone_')).sort()
        if (dirs.length === 0) {
            return null
        }
        return path.join(logsDir, dirs[dirs.length - 1], 'Power.log')
    } catch {
        return null
    }
}

export function isHearthstoneRunning(): boolean | null {
    try {
        if (isWindows) {
            const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq Hearthstone.exe', '/NH'],
                {
                    windowsHide: true,
                    timeout: 5000
                }).toString()
            return out.toLowerCase().includes('hearthstone.exe')
        }
        if (isMac) {
            try {
                execFileSync('pgrep', ['-x', 'Hearthstone'], { timeout: 5000 })
                return true
            } catch (e) {
                return (e as { status?: number }).status === 1 ? false : null
            }
        }
    } catch { /**/ }
    return null
}

export function lastSceneMode(powerLogPath: string): string | null {
    try {
        const content = fs.readFileSync(path.join(path.dirname(powerLogPath), 'LoadingScreen.log'), 'utf8')
        const modes = [...content.matchAll(/LoadingScreen\.OnSceneLoaded\(\).*currMode=(\w+)/g)]
        return modes.length > 0 ? modes[modes.length - 1][1] : null
    } catch {
        return null
    }
}

// A log.config helye enekul nincs power.log
function getLogConfigPath(): string | null {
    if (isMac) {
        return path.join(os.homedir(), 'Library', 'Preferences', 'Blizzard', 'Hearthstone', 'log.config')
    }
    if (isWindows) {
        const localAppData = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local')
        return path.join(localAppData, 'Blizzard', 'Hearthstone', 'log.config')
    }
    return null
}

// A Power loggernek ezek a settingek kellenek
const REQUIRED_LOGGERS = ['Power', 'LoadingScreen']
const LOGGER_BLOCK = (name: string) =>
    `[${name}]\nLogLevel=1\nFilePrinting=true\nConsolePrinting=false\nScreenPrinting=false\nVerbose=true\n`

//kiegesziti a logot
export function ensureLogConfig(): boolean {
    const configPath = getLogConfigPath()
    if (!configPath) {
        return false
    }
    try {
        let existing = ''
        if (fs.existsSync(configPath)) {
            existing = fs.readFileSync(configPath, 'utf8')
        }
        const missing = REQUIRED_LOGGERS.filter(l => !existing.includes(`[${l}]`))
        if (missing.length === 0) {
            return false
        }

        fs.mkdirSync(path.dirname(configPath), { recursive: true })
        const addition = missing.map(LOGGER_BLOCK).join('')
        fs.writeFileSync(configPath, existing ? existing.trimEnd() + '\n' + addition : addition)
        console.warn('[Platform] log.config kiegészítve (' + missing.join(', ') + ') — a Hearthstone-t újra kell indítani, hogy érvénybe lépjen!')
        return true
    } catch (e) {
        console.error('[Platform] log.config írása nem sikerült:', e)
        return false
    }
}

// macOS-en a 'panel' kell h latszodjon
export function getOverlayWindowOptions(): Partial<BrowserWindowConstructorOptions> {
    if (isMac) {
        return { type: 'panel' }
    }
    return {}
}

export function applyOverlayBehavior(win: BrowserWindow): void {
    win.setAlwaysOnTop(true, 'screen-saver')
    if (isMac) {// a teljes képernyős játék fölé teszi az ablakot
        win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
        win.setSimpleFullScreen(true)
    } else {
        win.setVisibleOnAllWorkspaces(true)
    }
}
