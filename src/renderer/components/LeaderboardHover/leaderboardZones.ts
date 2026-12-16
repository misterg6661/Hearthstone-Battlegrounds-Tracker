const SLOTS = 8
export interface LbCalib { top: number; bottom: number; left: number; right: number }
export const DEFAULT_CALIB: LbCalib = {
    top: 0.145,     // az első portré teteje (a KÉPERNYŐ magasságának arányában)
    bottom: 0.846,  // az utolsó portré alja
    left: -0.6695,  // A sáv széle a képernyő közepétől (negatív = balra)
    right: -0.5745,
}

// a képernyő mérete és az overlay ablak eltolása
export interface ScreenGeom { screenWidth: number; screenHeight: number; offsetX: number; offsetY: number }
function slotHeight(c: LbCalib): number {// egy portré-sáv magassága a két végpontból
    return (c.bottom - c.top) / SLOTS
}
const CALIB_KEY = 'bg-tracker.lb-calib.v3'
const LEGACY_CALIB_KEYS = ['bg-tracker.lb-calib', 'bg-tracker.lb-calib.v2']

export function loadCalib(): LbCalib {
    try {
        for (const k of LEGACY_CALIB_KEYS) {         //régi verziójú mentések takarítása
            localStorage.removeItem(k)
        }
        const raw = localStorage.getItem(CALIB_KEY)
        if (raw) {
            const saved = JSON.parse(raw)
            if (typeof saved?.top === 'number' && typeof saved?.bottom === 'number') { // a régi formátumú mentést throw
                return { ...DEFAULT_CALIB, ...saved }
            }
        }
    } catch { /* sérült/elérhetetlen tároló > alapérték */ }
    return DEFAULT_CALIB
}

export function saveCalib(c: LbCalib): void {
    try {
        localStorage.setItem(CALIB_KEY, JSON.stringify(c))
    } catch { /* ignore */ }
}

export interface LbZoneRect { left: number; top: number; width: number; height: number }
export function zoneRects(c: LbCalib, g: ScreenGeom): LbZoneRect[] { // a 8 portré-sáv téglalapjai az ablak koordinátáiban
    const h = g.screenHeight
    const slotH = slotHeight(c)
    return Array.from({ length: SLOTS }, (_, i) => ({
        left: g.screenWidth / 2 + h * c.left - g.offsetX,
        width: h * (c.right - c.left),
        top: h * (c.top + i * slotH) - g.offsetY,
        height: h * slotH,
    }))
}
const EDGE_TOLERANCE = 0.5
export function slotAt(x: number, y: number, c: LbCalib, g: ScreenGeom): number | null {
    const h = g.screenHeight
    const sx = x + g.offsetX, sy = y + g.offsetY
    const cx = g.screenWidth / 2
    if (sx < cx + h * c.left || sx > cx + h * c.right) return null
    const rel = (sy - h * c.top) / (h * slotHeight(c))
    if (rel < -EDGE_TOLERANCE || rel > SLOTS + EDGE_TOLERANCE) return null
    const slot = Math.min(SLOTS - 1, Math.max(0, Math.floor(rel)))
    return slot + 1
}
