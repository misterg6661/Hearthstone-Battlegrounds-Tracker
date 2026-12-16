import { app, Menu, Tray, nativeImage } from 'electron'
import fs from 'fs'             // Az overlay ablaknak nincs kerete és Dock-ikonja, ezért a kilépés a menüsor / tálca ikonjáról megy.
import path from 'path'
import { isMac } from './platform'

let tray: Tray | null = null

function trayImage(): Electron.NativeImage {
    if (isMac) {
        return nativeImage.createEmpty()
    }
    const icon = path.join(__dirname, '..', '..', '..', 'renderer', 'logo.png')
    if (!fs.existsSync(icon)) {
        return nativeImage.createEmpty()
    }
    const logo = nativeImage.createFromPath(icon)
    const img = logo.resize({ width: 16, height: 16, quality: 'best' })
    img.addRepresentation({ scaleFactor: 2, buffer: logo.resize({ width: 32, height: 32, quality: 'best' }).toPNG() })
    return img
}

export function createTray(): void {
    tray = new Tray(trayImage())
    if (isMac) {
        tray.setTitle('BG')
    }
    tray.setToolTip('BG Tracker')
    tray.setContextMenu(Menu.buildFromTemplate([
        { label: 'BG Tracker', enabled: false },
        { type: 'separator' },
        { label: 'Quit BG Tracker', click: () => app.quit() },
    ]))
}
