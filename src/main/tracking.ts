import { randomUUID } from 'crypto'
import { startLogParser } from './logparser/filewatcher'
import { EntityTracker, type CombatSnapshot } from './logparser/entityTracker'
import type { CombatState } from './logparser/boardState'                                       //powerlog kovetese
import { simulate } from './simulatorClient'
import { isSupported as memoryTribesSupported, readLobbyTribes } from './tribesReader'
import { cardData, dbfIdOf, computeLobbyTribes } from './cards/cardData'
import { buildSimulationInput } from './simulationInput'
import { send } from './ipc'
import { openCombat, closeCombat, discardCombat, hasOpenCombat } from './predictionLog'
import { isHearthstoneRunning, lastSceneMode } from './platform'
import { gameStarted, gameEnded } from './sessionRecap'
import { ensureClientId, logGameIdentity } from './dbSync'
import { TRIBE_NAMES, type OpponentInfo, type OpponentMinion, type LobbyInfo, type Minion } from '../../shared/types'

const COMBAT_ANIM_MAX_MS = 60000
const GAME_OVER_ANIM_MAX_MS = 90000
const MEMORY_RETRY_MS = 3000

let currentLogPath: string | null = null
let stopParser: (() => void) | null = null
let invalidate: (() => void) | null = null

export function getCurrentLogPath(): string | null {return currentLogPath}

// a kártyaadatok késve érkeznek
export function invalidateDerivedState(): void {invalidate?.()}

export function startTracking(logPath: string, battleTag: string): void {
    if (stopParser) {
        send('game-start', null)
    }
    stopParser?.()
    currentLogPath = logPath
    console.log('[LogParser] watching:', logPath)

    const tracker = new EntityTracker(battleTag)
    let lastTriplesJson = ''
    let lastShopBuff = { a: 0, h: 0 }
    let lastLobbyJson = ''
    invalidate = () => { tracker.invalidateCaches(); lastLobbyJson = '' }
    let backfilling = true     // menet közbeni indításnál a parser visszajátssza a meccset
    let bgDetected = false     // a visszajátszás talált-e BG-meccset
    let gameEndPending = false //mecs vége sessrecaphoz
    let gameEndRecorded = false
    let gameId: string = randomUUID()       // a meccs id oszekoti game es prediction jsonlt)
    let gameStartedAt: string | null = null

  // log teljese harcot kiir szoval kesletetes kell
    let opponentsFrozen = false
    let unfreezeTimer: NodeJS.Timeout | null = null
    let visualPhase: 'shop' | 'combat' = 'shop'
    let visualTurn: number | null = null
    let lastLogState: CombatState | null = null
    let visualGameOver = false
    let gameOverTimer: NodeJS.Timeout | null = null

    const clearUnfreezeTimer = () => {
        if (unfreezeTimer) {
            clearTimeout(unfreezeTimer); unfreezeTimer = null
        }
    }

    // minden combat-state kiküldés ezen megy át
    const sendCombatState = (state: CombatState | null) => {
        if (!state) {
            return
        }
        send('combat-state', {
            ...state,
            isGameOver: state.isGameOver && (visualGameOver || backfilling),
            phase: visualPhase,
            turn: visualPhase === 'combat' && visualTurn !== null ? visualTurn : state.turn,
        })
    }

    const sendVisualPhase = (phase: 'shop' | 'combat') => {
        if (visualPhase === phase) {
            return
        }
        visualPhase = phase
        sendCombatState(lastLogState)
    }

    const showGameOver = () => {
        if (gameOverTimer) {
            clearTimeout(gameOverTimer); gameOverTimer = null
        }
        if (visualGameOver) {
            return
        }
        visualGameOver = true
        sendCombatState(lastLogState)
    }

    const releaseOpponents = () => {
        clearUnfreezeTimer()
        if (!opponentsFrozen) {
            return
        }
        opponentsFrozen = false
        // a körszám még a fázisváltás előtt visszakerül a loghoz
        visualTurn = null
        sendVisualPhase('shop')
        tracker.commitPendingOpponent()
        tracker.invalidateCaches()
        send('opponents-update', enrichOpponents(tracker.getOpponents()))
    }

    // A lobby törzsei a játék memóriájából olvasva eleg egyszer
    let memoryTribes: string[] | null = null
    let lastMemoryAttempt = 0

    const tryReadMemoryTribes = () => {
        if (memoryTribes || !memoryTribesSupported()) {
            return
        }
        const now = Date.now()
        if (now - lastMemoryAttempt < MEMORY_RETRY_MS) {
            return
        }
        lastMemoryAttempt = now
        void readLobbyTribes().then(res => {
            if (!res.tribes || memoryTribes) {
                return
            }
            memoryTribes = res.tribes
            console.log('[Tribes] memóriából:', res.tribes.join(','))
            sendLobbyInfo()
        })
    }

    const sendLobbyInfo = () => {
        const info: LobbyInfo = {
            tribes: memoryTribes ?? computeLobbyTribes(tracker.getShopOfferCounts()),
            maxTechLevel: tracker.getMaxTechLevel(),
            isDuos: false,
        }
        const json = JSON.stringify(info)
        if (json !== lastLobbyJson) {
            lastLobbyJson = json
            send('lobby-info', info)
        }
    }

    const enrichBoard = (board: Minion[]): OpponentMinion[] => {
        const map = cardData.idMap
        if (!map) {
            return board
        }
        return board.map(m => ({
            ...m,
            name: (m.name && m.name !== m.cardId) ? m.name : (map[m.cardId]?.name ?? map[m.cardId.replace(/_G$/, '')]?.name ?? m.name),
            dbfId: dbfIdOf(m.cardId),
            baseAttack: map[m.cardId]?.attack,
            baseHealth: map[m.cardId]?.health,
        }))
    }

    const enrichOpponents = (opponents: OpponentInfo[]): OpponentInfo[] => {
        const map = cardData.idMap
        if (!map) {
            return opponents
        }
        return opponents.map(opp => ({
            ...opp,
            heroName: map[opp.heroCardId]?.name ?? opp.heroName,
            heroDbfId: map[opp.heroCardId]?.dbfId,
            board: enrichBoard(opp.board),
        }))
    }

    const runSimulation = (snap: CombatSnapshot) => {
        const input = buildSimulationInput(snap, cardData)
        const result = simulate(input)
        openCombat({ turn: snap.turn, input, result, gameId, opponentHeroCardId: snap.opponentHeroCardId ?? null })
        result.then(r => send('simulation-result', r))
    }

    const updateShopBuff = () => {
        const { idMap, baseStats } = cardData
        if (!idMap || !baseStats) {
            return
        }
        const offers = tracker.getShopMinions()
        const diffs = offers.flatMap(m => {
            //golden alap: x2
            const golden = m.cardId.endsWith('_G')
            const dbf = idMap[golden ? m.cardId.slice(0, -2) : m.cardId]?.dbfId
            const base = dbf !== undefined ? baseStats.get(dbf) : undefined
            if (!base) {
                return []
            }
            const mul = golden ? 2 : 1
            return [{ a: m.attack - base.attack * mul, h: m.health - base.health * mul }]
        })
        if (offers.length >= 2 && diffs.length === offers.length) {
            lastShopBuff = {
                a: Math.max(0, Math.min(...diffs.map(d => d.a))),
                h: Math.max(0, Math.min(...diffs.map(d => d.h))),
            }
        }
    }

    const handleTrackerEvents = (events: ReturnType<EntityTracker['processLine']>) => {
        for (const ev of events) {
            if (ev.type === 'COMBAT_SNAPSHOT') {
                const snap = ev.snapshot
                if (backfilling) {
                    tracker.commitPendingOpponent()
                    continue
                }
                opponentsFrozen = true
                visualTurn = snap.turn
                sendVisualPhase('combat')
                clearUnfreezeTimer()
                unfreezeTimer = setTimeout(releaseOpponents, COMBAT_ANIM_MAX_MS)
                send('combat-snapshot', snap)
                runSimulation(snap)
            } else if (ev.type === 'PLAYER_STATS') {
                updateShopBuff()
                send('player-stats', {
                    ...ev.stats,
                    shopBuffAttack: lastShopBuff.a,
                    shopBuffHealth: lastShopBuff.h,
                })

                const pairs = tracker.getPairs()
                const json = JSON.stringify(pairs)
                if (json !== lastTriplesJson) {
                    lastTriplesJson = json
                    send('triples-update', pairs)
                }
            } else if (ev.type === 'OPPONENTS') {
                if (!opponentsFrozen) {
                    send('opponents-update', enrichOpponents(ev.opponents))
                }
            } else if (ev.type === 'COMBAT_LOG_END') {
                if (!backfilling) {
                    closeCombat(lastLogState?.lastResult ?? 'draw', ev.damageDealt, ev.damageTaken)
                }
                if (backfilling || !opponentsFrozen) {
                    tracker.commitPendingOpponent()
                    continue
                }
                clearUnfreezeTimer()
                unfreezeTimer = setTimeout(releaseOpponents, COMBAT_ANIM_MAX_MS)
            } else if (ev.type === 'GAME_OVER_ANIM') {
                showGameOver()
            } else if (ev.type === 'COMBAT_ANIM_END') {
                releaseOpponents()
            } else if (ev.type === 'BG_GAME_DETECTED') {
                bgDetected = true
                if (!backfilling) {
                    gameStarted()
                }
                send('bg-game-active', true)
            } else if (ev.type === 'TIER7_AVAILABLE') {
                send('tier7-available', null)
            } else if (ev.type === 'GAME_START') {
                const identity = logGameIdentity(logPath, ev.logTime, ensureClientId())
                gameId = identity?.gameId ?? randomUUID()
                gameStartedAt = identity?.startedAt ?? (backfilling ? null : new Date().toISOString())
                bgDetected = false
                gameEndPending = false
                gameEndRecorded = false
                discardCombat()
                lastShopBuff = { a: 0, h: 0 }
                lastLobbyJson = ''
                memoryTribes = null
                lastMemoryAttempt = 0
                clearUnfreezeTimer()
                opponentsFrozen = false
                visualPhase = 'shop'
                visualTurn = null
                lastLogState = null
                visualGameOver = false

                if (gameOverTimer) {
                    clearTimeout(gameOverTimer); gameOverTimer = null
                }
                send('game-start', null)
            }
        }
    }

    const recordGameEnd = () => {
        gameEndPending = false
        if (gameEndRecorded || backfilling || !bgDetected) {
            return
        }
        const summary = tracker.getGameSummary()
        if (!summary) {
            return
        }
        gameEndRecorded = true
        const map = cardData.idMap
        const baseHero = summary.heroCardId.replace(/_SKIN_\w+$/, '')
        gameEnded({
            heroCardId: summary.heroCardId,
            heroName: map?.[summary.heroCardId]?.name ?? map?.[baseHero]?.name ?? summary.heroCardId,
            placement: lastLogState?.lastResult === 'win' && summary.placement === 0 ? 1 : summary.placement,
            board: enrichBoard(summary.board),
            gameId,
            startedAt: gameStartedAt,
            lobbyTribes: (memoryTribes ?? computeLobbyTribes(tracker.getShopOfferCounts())).map(t => TRIBE_NAMES[t] ?? t),
            combatCount: tracker.getCombatCount(),
            gameBuild: tracker.getGameBuild(),
            heroOffers: tracker.getHeroOffers(),
            shopOffers: tracker.getShopOffers(),
        })
    }

    const stopWatching = startLogParser(logPath, battleTag, {
        onStateChange: (state) => {
            lastLogState = state
            sendCombatState(state)
            // a meccs utolsó harca után nincs shop-kör, a kiesés zárja le a harcot
            if (state.isGameOver && hasOpenCombat() && !backfilling) {
                const actual = state.lastResult ?? 'loss'
                closeCombat(actual, 0, actual === 'loss' ? state.lastDamage : 0)
            }
            if (state.isGameOver && !gameEndRecorded) {
                gameEndPending = true
            }
            if (state.isGameOver && !visualGameOver && !backfilling && !gameOverTimer) {
                gameOverTimer = setTimeout(showGameOver, GAME_OVER_ANIM_MAX_MS)
            }
        },
        onLine: (line) => handleTrackerEvents(tracker.processLine(line)),
        onChunkEnd: () => {
            handleTrackerEvents(tracker.onChunkEnd())
            if (gameEndPending) {
                recordGameEnd()
            }
            tryReadMemoryTribes()
            sendLobbyInfo()
        },
    })
    stopParser = () => {
        stopWatching()
        clearUnfreezeTimer()
        if (gameOverTimer) {
            clearTimeout(gameOverTimer); gameOverTimer = null
        }
        opponentsFrozen = false
    }
    backfilling = false //szinkron
    const backfilledState = lastLogState as CombatState | null
    gameEndPending = false
    gameEndRecorded = !!backfilledState?.isGameOver
    if (backfilledState?.isGameOver && !visualGameOver) {
        gameOverTimer = setTimeout(showGameOver, GAME_OVER_ANIM_MAX_MS)
    }
    handleTrackerEvents(tracker.onChunkEnd())
    if (bgDetected && !backfilledState?.isGameOver && !isLiveGame(logPath)) {
        console.log('[LogParser] a log utolsó meccse már nem fut — overlay rejtve')
        send('game-start', null)
        return
    }
    tryReadMemoryTribes()
    sendLobbyInfo()
}

function isLiveGame(logPath: string): boolean {
    if (isHearthstoneRunning() === false) {
        return false
    }
    const mode = lastSceneMode(logPath)
    return mode === null || mode === 'GAMEPLAY'
}
