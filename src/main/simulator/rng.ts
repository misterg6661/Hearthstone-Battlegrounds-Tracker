export type Rng = () => number
export function makeRng(seed?: number): Rng {
    let a = (seed ?? Math.floor(Math.random() * 0xffffffff)) >>> 0
    return function () { // Seedelhető RNG (mulberry32) Sseed nélkül Math.random-alapú

        a |= 0; a = (a + 0x6D2B79F5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

export function pick<T>(rng: Rng, arr: T[]): T {
    return arr[Math.floor(rng() * arr.length)]
}
