// What every page has to offer, whatever it looks like. The tests know nothing else about it. In the page itself:
// - Whole song and Loop are radio buttons with visible names. The buttons themselves may be hidden.
// - The card at the pointer has the role "tooltip". The first level in it, in dB, is that of everything at the spot. It
//   may go away where nothing is.
// - What a click adds is in a region called "Details". Where nobody has played, it says something else than where it is
//   silent, also while no track is selected. The same goes for a selected track that has not been heard and one that is silent.
// - The lines are worded as in WALKTHROUGHS.md.
declare global {
  interface Window {
    /** Max gives this to the page: https://docs.cycling74.com/legacy/max8/vignettes/jweb. In the tests it is a stand-in. */
    max?: { bindInlet: (name: string, listen: (text: string) => void) => void; outlet?: () => void }
    /** The page gives this to the tests: where a spot is in the window. A look that moves spots around has to say so here. */
    whereIs?: (place: number, row: number) => { readonly x: number; readonly y: number }
  }
}

/** The messages arrive under this name, each as JSON text. `live` is not built yet and may still change that, here only. */
export const inlet = 'message'
