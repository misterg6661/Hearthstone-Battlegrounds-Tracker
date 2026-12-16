import * as fs from 'fs';
import {parseLine} from "./lineParser";
import {applyEvent, initialState, type CombatState} from "./boardState";

const DEBUG_RAW = process.env.BG_TRACKER_DEBUG === '1'
export interface LogParserHooks {
    onStateChange: (state: CombatState) => void
    onLine?: (line: string) => void
    onChunkEnd?: () => void
}

// A Windows-os Hearthstone CRLF sorvégekkel ír, a macOS-es LF-fel;
export function splitLogLines(text: string): string[] {
    return text.split(/\r?\n/)
}

// logpath: power.log elérési út; myName: saját BTag
// Visszatérés: leállító függvény (az útvonalváltásnál kell — a HS minden indításnál új mappát csinál)
export function startLogParser(logpath: string, myName: string, hooks: LogParserHooks){
    let state = initialState();
    let fileOffset = 0;
    let stopped = false;

    function readNewLines(){
        if (stopped) {
            return;
        }
        // Ha a fájl még nem létezik kihagyjuk okosba
        if(!fs.existsSync(logpath)) {return;}
        const {size} = fs.statSync(logpath);
        // fajlmeret nem valtozik = nincs uj adat
        if(size <= fileOffset) {return;}

        const buffer = Buffer.alloc(size - fileOffset);
        const fd = fs.openSync(logpath, 'r');
        fs.readSync(fd, buffer, 0, buffer.length, fileOffset);
        fs.closeSync(fd);
        fileOffset = size;

        const lines = splitLogLines(buffer.toString('utf8'));
        for(const l of lines){
            if (DEBUG_RAW) {
                console.log('[RAW]', l)
            }
            hooks.onLine?.(l)
            const event = parseLine(l, myName);
            if(event){
                if (DEBUG_RAW) {
                    console.log('[LogParser] event:', event)
                }
                state = applyEvent(state, event);
                hooks.onStateChange(state);
            }
        }
        hooks.onChunkEnd?.()
    }
    // Menet közbeni indításnál az utolsó CREATE_GAME-től visszajátsszuk a folyamatban lévő meccset.
    if (fs.existsSync(logpath)) {
        fileOffset = findCurrentGameOffset(logpath)
        readNewLines()   // szinkron catch-up
    }
    // 500ms uj sor ellenorzes
    const interval = setInterval(readNewLines, 500);
    return () => { stopped = true; clearInterval(interval) };
}

// Megkeresi a folyamatban lévő játék kezdetét (utolsó CREATE_GAME byte-offsetje), blokkos read
export const TAIL_CHUNK = 8 * 1024 * 1024   // 8 MB-os lépések
const MAX_SCAN = 256 * 1024 * 1024   // eennl regeb no go mint Duranda xdddd Toro megmonta

export function findCurrentGameOffset(logpath: string): number {
    try {
        const { size } = fs.statSync(logpath)
        const marker = Buffer.from('GameState.DebugPrintPower() - CREATE_GAME')
        const fd = fs.openSync(logpath, 'r')
        try {
            let end = size
            const limit = Math.max(0, size - MAX_SCAN)
            while (end > limit) {
                const start = Math.max(limit, end - TAIL_CHUNK)
                const buf = Buffer.alloc(end - start)
                fs.readSync(fd, buf, 0, buf.length, start)
                const idx = buf.lastIndexOf(marker)
                if (idx >= 0) {
                    // a sor elején hessz hogy a CREATE_GAME meglegyen
                    const lineStart = buf.lastIndexOf(0x0a, idx)
                    return start + (lineStart >= 0 ? lineStart + 1 : 0)
                }
                end = start + marker.length
                if (start === limit) {
                    break
                }
            }
        } finally {
            fs.closeSync(fd)
        }
        console.warn('[LogParser] Nincs CREATE_GAME,fájl végét nézzűk')
        return size
    } catch (e) {
        console.error('[LogParser] backfill offset hiba:', e)
        try { return fs.statSync(logpath).size } catch { return 0 }
    }
}
