import fs from 'fs'
import path from 'path'
import { app } from 'electron'

interface AppConfig {
    battleTag: string
}

function detectBattleTag(logPath: string): string | null {
    if (!fs.existsSync(logPath)) return null
    const content = fs.readFileSync(logPath, 'utf8')
    const match = content.match(/TAG_CHANGE Entity=(.+?)tag=MULLIGAN_STATE value=INPUT/)
    return match ? match[1].trim() : null
}

export function loadConfig(logPath: string): AppConfig {
    const configPath = path.join(app.getPath('userData'), 'config.json')

    if (fs.existsSync(configPath)) {
        const config: AppConfig =
            JSON.parse(fs.readFileSync(configPath, 'utf8'))
        if (config.battleTag) {
            console.log(`[Config] BattleTag betöltve:${config.battleTag}`)
            return config
        }
    }

    const detected = detectBattleTag(logPath)
    if (detected) {
        const config: AppConfig = { battleTag: detected }
        fs.writeFileSync(configPath, JSON.stringify(config,
            null, 2))
        console.log(`[Config] BattleTag:${detected}`)
        return config
    }

    console.warn('[Config] BattleTag nem található!')
    return { battleTag: '' }
}