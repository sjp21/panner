// What every page has to offer, whatever it looks like. The tests know nothing else about it.
declare global {
  interface Window {
    /** Max gives this to the page: https://docs.cycling74.com/legacy/max8/vignettes/jweb. In the tests it is a stand-in. */
    max?: { bindInlet(name: string, listen: (text: string) => void): void }
    /** The page gives this to the tests: where a spot is in the window. A look that moves spots around has to say so here. */
    whereIs?: (place: number, row: number) => { readonly x: number; readonly y: number }
  }
}

/** The messages arrive under this name, each as JSON text. `live` is not built yet and may still change that, here only. */
export const inlet = 'message'
