import path from 'path'
import fs from 'fs'
import { Worker } from 'worker_threads'
import type { SimulationInput, SimulationResult } from '../../shared/types'

const EMPTY_RESULT: SimulationResult = {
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
}

const workerPath = path.join(__dirname, 'simulator', 'worker.js')

let worker: Worker | null = null
let nextRequestId = 1
const pending = new Map<number, (result: SimulationResult) => void>()

function ensureWorker(): Worker | null {
    if (worker) {
        return worker
    }
    if (!fs.existsSync(workerPath)) {
        console.warn('[Simulator] worker.js nem található')
        return null
    }
    worker = new Worker(workerPath)
    worker.on('message', (msg: { id: number; result: SimulationResult }) => {
        const resolve = pending.get(msg.id)
        if (resolve) {
            pending.delete(msg.id)
            resolve(msg.result)
        }
    })
    worker.on('error', (e) => {
        console.error('[Simulator] worker hiba:', e)
        for (const resolve of pending.values()) {
            resolve(EMPTY_RESULT)
        }
        pending.clear()
        worker = null
    })
    worker.on('exit', () => { worker = null })
    return worker
}

export function simulate(input: SimulationInput): Promise<SimulationResult> {
    const w = ensureWorker()
    if (!w) {
        return Promise.resolve(EMPTY_RESULT)
    }
    return new Promise((resolve) => {
        const id = nextRequestId++
        pending.set(id, resolve)
        w.postMessage({ id, input })
    })
}

export function shutdownSimulator(): void {
    worker?.terminate()
    worker = null
}
