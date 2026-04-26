import { contextBridge, ipcRenderer } from 'electron'

interface SimulationResult {
    winChance: number
    lossChance: number
    tieChance: number
    avgDamage: number
}

contextBridge.exposeInMainWorld('electronAPI', {
    onSimulationResult: (callback: (data: SimulationResult) => void) => {
        ipcRenderer.on('simulation-result', (_event, data) => callback(data))
    },
        setIgnoreMouseEvents: (ignore: boolean) => ipcRenderer.send('set-ignore-mouse-events', ignore),
    getBgCards: () => ipcRenderer.invoke('get-bg-cards'),
    onCombatState: (callback: (state: any) => void) => {
        ipcRenderer.on('combat-state', (_event, state) => callback(state))
    },
})