// electron belépés
import { app, BrowserWindow } from 'electron'
import path from 'path'

function createWindow() {
    const window = new BrowserWindow({
        width: 1000,
        height: 600,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
        }
    })

    if (process.env.NODE_ENV === 'development') {
        window.loadURL('http://localhost:5173')
    } else {
        window.loadFile(path.join(__dirname, '../renderer/index.html'))
    }
}

// ezek kívül vannak a createWindow-on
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