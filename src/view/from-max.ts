declare global {
  interface Window {
    /** https://docs.cycling74.com/legacy/max8/vignettes/jweb */
    max?: { readonly bindInlet: (name: string, listen: (...words: readonly (string | number)[]) => void) => void; readonly outlet: (...words: readonly (string | number)[]) => void }
    /** Each file with sound calls this. */
    arrived?: (file: number, at: number, isBeatWhole: boolean, messages: readonly unknown[]) => void
    /** And each file with what was heard before the page was there: src/live/history.ts. It is read again by every page, so it has no number of its own. */
    heardBefore?: (messages: readonly unknown[]) => void
  }
}

type Hears = { readonly begin: (firstFile: number, lastFileFromBefore: number | undefined) => void; readonly arrived: NonNullable<Window['arrived']>; readonly lost: (name: string) => void }
type Say = (...words: readonly (string | number)[]) => void

const [asksEvery, saysItIsThereEvery] = [500, 2000]

/** What Max says to the page. Gives back how the page answers, and how it asks Max to begin. */
export function fromMax({ begin, arrived, lost }: Hears): { readonly say: Say; readonly greet: () => void } {
  let isListening = false
  let hasBegun = false
  let isHeardInTitle = true
  let asked = 0
  // Max can drop all that a page says, but hands on its title: https://github.com/2nist/ableton-agent-toolkit/blob/HEAD/docs/m4l-scaffolding-risk.md
  const say: Say = (...words) => {
    if (window.max && 'outlet' in window.max) window.max.outlet(...words)
    if (words[0] !== 'got') return
    got = words
    if (isHeardInTitle) document.title = words.join(' ')
  }
  // The worker can take many seconds over a big song. Without a word from the page, Max would take it for closed.
  let got: readonly (string | number)[] | undefined
  let times = 0
  setInterval(() => {
    if (!got) return
    if (window.max && 'outlet' in window.max) window.max.outlet(...got)
    if (isHeardInTitle) document.title = [...got, ++times].join(' ')
  }, saysItIsThereEvery)

  function listen(): void {
    if (isListening || !window.max || !('bindInlet' in window.max)) return
    isListening = true
    window.max.bindInlet('begin', (firstFile, answersBy, lastFileFromBefore) => {
      hasBegun = true
      isHeardInTitle = answersBy === 'title'
      got = undefined
      begin(Number(firstFile), lastFileFromBefore === undefined ? undefined : Number(lastFileFromBefore))
    })
    window.max.bindInlet('st_file', (file, name) => {
      const script = document.createElement('script')
      // In the order that they were sent, also when a later one is there sooner.
      script.async = false
      script.dataset.file = String(file)
      script.addEventListener('load', () => { script.remove() })
      script.addEventListener('error', () => { lost(String(name)) })
      script.src = `${name}?${file}`
      document.head.append(script)
    })
  }
  // Max can connect to a page after it has loaded: seen in Live 11 on 2026-12-31. So the page asks until Max begins.
  function greet(): void {
    if (hasBegun) return
    listen()
    asked++
    document.title = `hello ${asked}`
    say('hello', asked)
    setTimeout(greet, asksEvery)
  }

  let first: unknown
  window.arrived = (file, at, whole, messages) => { arrived(file, at, whole, messages.filter((m) => { const { kind, source } = m as { kind: string; source?: unknown }; if (kind !== "measured") return true; first ??= JSON.stringify(source); return JSON.stringify(source) !== first })) }
  window.heardBefore = (messages) => { arrived(Number(document.currentScript?.dataset.file), Date.now(), true, messages) }
  return { say, greet }
}
