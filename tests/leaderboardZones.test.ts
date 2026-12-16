import { describe, it, expect } from 'vitest'
import { slotAt, zoneRects, DEFAULT_CALIB, type ScreenGeom } from '../src/renderer/components/LeaderboardHover/leaderboardZones'

const H = 1250
const W = 2000
const X = 240
// teljes képernyőt fedő ablak (nincs eltolás)
const FULL: ScreenGeom = { screenWidth: W, screenHeight: H, offsetX: 0, offsetY: 0 }
//portré center
const CENTERS: [number, number][] =
     [[248, 1],
      [345, 2],
       [460, 3],
        [552, 4],
         [655, 5],
          [762, 6],
           [865, 7],
            [975, 8],]

describe('leaderboard hover zónák', () => {
    it('a 8 sáv a valid helyre mennek', () => {
        const rects = zoneRects(DEFAULT_CALIB, FULL)
        expect(rects).toHaveLength(8)
        expect(rects[0].top).toBeCloseTo(DEFAULT_CALIB.top * H, 1)                      // első portré teteje
        expect(rects[7].top + rects[7].height).toBeCloseTo(DEFAULT_CALIB.bottom * H, 1) // utolsó portré alja
    })

    it('a sávon kívül (jobbra / fent / lent) nincs hover', () => {
        expect(slotAt(600, 500, DEFAULT_CALIB, FULL)).toBeNull()   // a tábla közepe
        expect(slotAt(X, 40, DEFAULT_CALIB, FULL)).toBeNull()      // lista felett
        expect(slotAt(X, 1230, DEFAULT_CALIB, FULL)).toBeNull()    // lista alatt
    })

    it('más felbontáson arányosan ugyanoda esik', () => {
        const h2 = 1080
        const scale = h2 / H
        const geom: ScreenGeom = { screenWidth: W * scale, screenHeight: h2, offsetX: 0, offsetY: 0 }
        for (const [y, expected] of CENTERS) {expect(slotAt(X * scale, y * scale, DEFAULT_CALIB, geom)).toBe(expected)}
    })

    it('más képarányon (16:9) is a portrékra esik, kepernyo kozepe merespont brev', () => {
        const geom: ScreenGeom = { screenWidth: 1536, screenHeight: 864, offsetX: 0, offsetY: 0 }
        const r = zoneRects(DEFAULT_CALIB, geom)[0]
        expect(r.left).toBeCloseTo(0.215 * 864, -1)
        expect(r.left + r.width).toBeCloseTo(0.315 * 864, -1)
        const midX = 0.265 * 864
        for (const [y, expected] of CENTERS) {expect(slotAt(midX, y * 864 / H, DEFAULT_CALIB, geom)).toBe(expected)}
        expect(slotAt(0.15 * 864, CENTERS[0][0] * 864 / H, DEFAULT_CALIB, geom)).toBeNull()
    })
})
