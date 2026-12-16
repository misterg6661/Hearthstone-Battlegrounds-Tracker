import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import { send } from './ipc'
import type { SimulationInput, SimulationResult } from '../../shared/types' // Mérési napló: minden harc jóslata + valós kimenete a userData/predictions.jsonl-be.
                                                                            // A szimuláció bemenete is bekerül, így a harc a Power.log nélkül is visszajátszható.
type Outcome = 'win' | 'loss' | 'draw'
interface OpenCombat {
    turn: number
    gameId: string
    opponentHeroCardId: string | null
    input: SimulationInput
    result: Promise<SimulationResult>
}

const accuracyStats = { total: 0, correct: 0 }
let currentCombat: OpenCombat | null = null

const predictedOf = (p: SimulationResult): Outcome =>
    p.winChance >= p.lossChance && p.winChance >= p.drawChance ? 'win' :
    p.lossChance >= p.drawChance ? 'loss' : 'draw'

export function openCombat(combat: OpenCombat): void {currentCombat = combat}
export function hasOpenCombat(): boolean {return currentCombat !== null}
export function discardCombat(): void {currentCombat = null}
export function closeCombat(actual: Outcome, damageDealt: number, damageTaken: number): void {
    const c = currentCombat
    currentCombat = null
    if (!c) {
        return
    }
    c.result.then(p => {
        accuracyStats.total++
        if (predictedOf(p) === actual) {
            accuracyStats.correct++
        }
        send('prediction-accuracy', { ...accuracyStats })
        writePrediction(c, p, actual, damageDealt, damageTaken)
    })
}

function writePrediction(c: OpenCombat, p: SimulationResult, actual: Outcome, damageDealt: number, damageTaken: number): void {
    const actualDamage = actual === 'win' ? damageDealt : actual === 'loss' ? damageTaken : 0
    const predMin = actual === 'win' ? p.minDamageDealt : p.minDamageTaken
    const predMax = actual === 'win' ? p.maxDamageDealt : p.maxDamageTaken     // győzelemnél / vereségnél mindig van sebzés
    const ghost = actual === 'win' && c.input.enemyHp <= 0
    const damageMeasured = actual === 'draw' || ghost || actualDamage > 0
    const line = JSON.stringify({
        ts: new Date().toISOString(),
        gameId: c.gameId,
        turn: c.turn,
        opponentHeroCardId: c.opponentHeroCardId,
        predicted: predictedOf(p), actual,
        winChance: p.winChance,
        drawChance: p.drawChance,
        lossChance: p.lossChance,
        avgDamageDealt: p.avgDamageDealt,
        minDamageDealt: p.minDamageDealt,
        maxDamageDealt: p.maxDamageDealt,
        avgDamageTaken: p.avgDamageTaken,
        minDamageTaken: p.minDamageTaken,
        maxDamageTaken: p.maxDamageTaken,
        actualDamage, damageMeasured,
        damageOutOfRange: damageMeasured && actual !== 'draw' && (actualDamage < predMin || actualDamage > predMax),
        input: c.input,
    }) + '\n'
    try {
        fs.appendFileSync(path.join(app.getPath('userData'), 'predictions.jsonl'), line)
    } catch { /*  */ }
}
