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
    }
})