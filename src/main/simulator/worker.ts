// worker_threads belépő: a szimuláció itt fut,
import { parentPort } from 'worker_threads'
import { runSimulation } from './index'
import type { SimulationInput } from '../../../shared/types'

parentPort!.on('message', (msg: { id: number; input: SimulationInput }) => {
    try {
        parentPort!.postMessage({ id: msg.id, result: runSimulation(msg.input) })
    } catch (e) {
        console.error('[SimWorker] hiba:', e)
        parentPort!.postMessage({
            id: msg.id,
            result: {
                winChance: 0,
                lossChance: 0,
                drawChance: 0,
                avgDamageDealt: 0,
                avgDamageTaken: 0,
                minDamageDealt: 0,
                maxDamageDealt: 0,
                minDamageTaken: 0,
                maxDamageTaken: 0,
                lethalChance: 0,
                deathChance: 0,
                iterations: 0,
            },
        })
    }
})
