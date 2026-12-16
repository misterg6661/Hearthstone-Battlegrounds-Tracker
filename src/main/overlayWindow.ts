import { app, BrowserWindow, screen } from 'electron'
import path from 'path'
import { getOverlayWindowOptions, applyOverlayBehavior } from './platform'

let overlayWindow: BrowserWindow | null = null

export function getOverlayWindow(): BrowserWindow | null {
    return overlayWindow && !overlayWindow.isDestroyed() ? overlayWindow : null
}

export function createOverlayWindow(): void {
    const { width, height } = screen.getPrimaryDisplay().bounds
    const win = new BrowserWindow({
        width,
        height,
        x: 0,
        y: 0,
        transparent: true,
        frame: false,
        hasShadow: false,
        backgroundColor: '#00000000',
        skipTaskbar: true,
        ...getOverlayWindowOptions(),
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
        },
    })
    overlayWindow = win
    applyOverlayBehavior(win)
    if (app.isPackaged) {
        win.loadFile(path.join(__dirname, '..', '..', '..', 'renderer', 'index.html'))
    } else {
        win.loadURL('http://localhost:5173')
    }
    // a katt a jatekba no overlay
    win.setIgnoreMouseEvents(true, { forward: true })
    win.on('closed', () => { overlayWindow = null })
}
