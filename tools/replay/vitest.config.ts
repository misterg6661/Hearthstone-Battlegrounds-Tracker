// A visszajátszó mérés külön konfigurációval fut, hogy az `npm test` gyors és naplófüggetlen maradjon.
import { defineConfig } from 'vitest/config'
export default defineConfig({
    test: {
        include: ['tools/replay/replay.ts'],
        testTimeout: 3_600_000,
        // a mérés eredménye a konzolra megy, sikeres futásnál is látszódjon
        reporters: ['verbose'],
        silent: false,
    },
})
