

interface Window {
    electronAPI: {
        onSimulationResult: (callback: (data: any) => void) => void
        setIgnoreMouseEvents: (ignore: boolean) => void
        getBgCards: () =>
            Promise<import('../../../shared/types').BgCard[]>
    }
}
