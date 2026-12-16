import fs from 'fs'
import path from 'path' //power.log mentése

const CHUNK = 8 * 1024 * 1024

export function appendNewBytes(src: string, dest: string, offset: number): number {
    let size: number
    try {
        size = fs.statSync(src).size
    } catch {
        return offset
    }
    if (size <= offset) {
        return offset
    }
    const input = fs.openSync(src, 'r')
    const output = fs.openSync(dest, 'a')
    try {
        const buf = Buffer.allocUnsafe(Math.min(CHUNK, size - offset))
        while (offset < size) {
            const n = fs.readSync(input, buf, 0, Math.min(buf.length, size - offset), offset)
            if (n <= 0) {
                break
            }
            fs.writeSync(output, buf, 0, n)
            offset += n
        }
    } finally {
        fs.closeSync(input)
        fs.closeSync(output)
    }
    return offset
}

// A mentés nevea  log-mappa nevéből: Hearthstone_2026_10_12_21_59_03-Power.log
export function archiveNameFor(logPath: string): string {
    return `${path.basename(path.dirname(logPath))}-${path.basename(logPath)}`
}
//minden uj log = uj mentes
export function startLogArchiver(archiveDir: string, getLogPath: () => string | null, intervalMs = 5000): () => void {
    let src: string | null = null
    let offset = 0
    const step = () => {
        try {
            const current = getLogPath()
            if (!current) {
                return
            }
            fs.mkdirSync(archiveDir, { recursive: true })
            const dest = path.join(archiveDir, archiveNameFor(current))
            if (current !== src) {
                src = current
                // resis trakker onnan folyt. ahol stop
                offset = fs.existsSync(dest) ? fs.statSync(dest).size : 0
            }
            offset = appendNewBytes(current, dest, offset)
        } catch (e) {
            console.warn('[LogArchiver] mentés sikertelen:', e)
        }
    }
    step()
    const timer = setInterval(step, intervalMs)
    return () => clearInterval(timer)
}
