import fs from 'fs'
import path from 'path'
import { app } from 'electron'

export interface AppConfig {
    battleTag: string
    logsDir?: string                //kezi felülbírálás, ha az automatikus log-mappa detektálás nem findol
    blizzardClientId?: string       // Blizzard API kulcsok
    blizzardClientSecret?: string
    clientId?: string
    dbUpload?: boolean              //közöd adb
    supabaseUrl?: string
    supabaseAnonKey?: string
}

function configPath(): string {
    return path.join(app.getPath('userData'), 'config.json')
}

export function loadConfig(): AppConfig {
    try {
        if (fs.existsSync(configPath())) {
            return { battleTag: '', ...JSON.parse(fs.readFileSync(configPath(), 'utf8')) }
        }
    } catch (e) {
        console.error('[Config] config.json olvasási hiba:', e)
    }
    return { battleTag: '' }
}

export function saveConfig(config: AppConfig): void {
    try {
        fs.writeFileSync(configPath(), JSON.stringify(config, null, 2))
    } catch (e) {
        console.error('[Config] config.json írási hiba:', e)
    }
}

// BattleTag automatikus detektálása a logból (mulligan input sor alapján)
export function detectBattleTag(logPath: string): string | null {
    try {
        if (!fs.existsSync(logPath)) {
            return null
        }
        const content = fs.readFileSync(logPath, 'utf8')
        const match = content.match(/TAG_CHANGE Entity=(.+?)tag=MULLIGAN_STATE value=INPUT/)
        return match ? match[1].trim() : null
    } catch {
        return null
    }
}

// Config betöltés + battleTag pótlás a logból hha nincs meg
export function loadConfigWithBattleTag(logPath: string | null): AppConfig {
    const config = loadConfig()
    if (config.battleTag) {
        console.log(`[Config] BattleTag betöltve: ${config.battleTag}`)
        return config
    }
    if (logPath) {
        const detected = detectBattleTag(logPath)
        if (detected) {
            config.battleTag = detected
            saveConfig(config)
            console.log(`[Config] BattleTag detektálva: ${detected}`)
            return config
        }
    }
    console.warn('[Config] BattleTag nem található!')
    return config
}
