// electron belépés
import {fetchBgCards} from './cardFetcher'
import { app, BrowserWindow , screen, ipcMain} from 'electron'
import path from 'path'

let mainWindow: BrowserWindow

function createWindow() {
    const { width, height } = screen.getPrimaryDisplay().bounds;
    console.log('createWindow called')
    console.log(width, height)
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
        type: 'panel',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
        }
    })
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.setIgnoreMouseEvents(true, { forward: true })
}

ipcMain.on('set-ignore-mouse-events', (_, ignore: boolean) => {
    mainWindow.setIgnoreMouseEvents(ignore, { forward: true })
})

ipcMain.handle('get-bg-cards', async () => {
    return await fetchBgCards()
})

app.whenReady().then(() => {
    createWindow()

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