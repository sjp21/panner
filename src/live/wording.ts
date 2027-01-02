type Connects = 'when Set up is pressed' | 'by itself'

/** What helps while something isn't connected. */
export function wordingFor(connects: Connects) {
  const isItself = connects === 'by itself'
  return {
    pressedWhilePlaying: 'Stop playback first. Then press Set up.',
    connect: (isPlaying: boolean) => {
      if (isItself) return isPlaying ? 'Stop playback, and Panner connects the rest by itself.' : 'Panner connects the rest by itself.'
      return isPlaying ? 'Stop playback, then press Set up.' : 'Press Set up.'
    },
    addCopies: (count: number, isPlaying: boolean) => {
      const add = `Add ${count} more cop${count === 1 ? 'y' : 'ies'} of Panner next to this one`
      if (isItself) return isPlaying ? `${add}. Then stop playback, and Panner connects the rest by itself.` : `${add}. Panner then connects the rest by itself.`
      return isPlaying ? `${add}. Then stop playback and press Set up.` : `${add}, then press Set up.`
    },
  }
}

/** The one place to change once connecting happens by itself. */
export const wording = wordingFor('when Set up is pressed')
