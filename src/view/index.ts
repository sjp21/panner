import { places } from '../core'
import { frame, left, sizeOf, top } from './frame'
import { fromMax } from './from-max'
import type { Answer, Scene } from './scene'
import { spreadOf } from './spread'
import { startWorker, work } from './worker'

declare global {
  interface Window {
    /** Where a spot is in the window, for the tests. */
    whereIs?: (place: number, row: number) => { readonly x: number; readonly y: number }
  }
}

function page(code: string): void {
  const maxAtStart = typeof window.max
  const { show, wait, showCard, pointAt } = frame()
  let firstFile = Infinity
  let files = 0
  let latest: Scene | undefined
  let shownAt = 0
  let waits: number[] = []
  let timesThere: number[] = []

  let hasBegun = false
  let lastFromBefore = -Infinity
  let isLoading = false
  const waitFor = (taken: number) => {
    const all = lastFromBefore - firstFile + 1
    isLoading = all > 1 && taken < all
    wait(isLoading ? `${Math.round(100 * taken / all)}%` : '')
  }
  const { say, greet } = fromMax({
    begin: (first, lastFileFromBefore) => {
      hasBegun = true
      firstFile = first
      lastFromBefore = lastFileFromBefore ?? -Infinity
      waitFor(0)
      files = 0
      waits = []
      timesThere = []
      tell({ kind: 'begin', lastFileFromBefore })
      measure()
    },
    arrived: (file, at, isBeatWhole, messages) => {
      if (file < firstFile) return
      files++
      tell({ kind: 'arrived', file, at, isBeatWhole, messages })
    },
    lost: (name) => {
      trouble(`The file ${name} did not come.`)
      say('hello', name)
    },
  })
  const troubles: string[] = []
  const trouble = (words: string) => {
    troubles.push(words)
    say('trouble', encodeURIComponent(words))
  }

  function put(scene: Scene): void {
    show(hasBegun && !isLoading ? scene : { ...scene, words: isLoading ? 'Loading what you played so far.' : 'Waiting for Live.' })
    const now = Date.now()
    if (scene.isHeard) {
      if (latest?.isPlaying && scene.isPlaying) waits.push(now - shownAt)
      if (scene.isNew) say('shown', scene.file, now - scene.at)
      if (scene.isThere) timesThere.push(now - scene.at)
    }
    latest = scene
    shownAt = now
    tell({ kind: 'shown' })
  }
  function numbers(words: string): void {
    const total = waits.reduce((sum, wait) => sum + wait, 0)
    const memory = 'memory' in performance && typeof performance.memory === 'object' && performance.memory !== null && 'usedJSHeapSize' in performance.memory ? `${Math.round(Number(performance.memory.usedJSHeapSize) / 1e6)} MB` : 'not known'
    say('numbers', encodeURIComponent([
      `files that came: ${files}`, words,
      `pictures a second while playing: ${total > 0 ? (1000 * waits.length / total).toFixed(1) : 'not measured'}, between two: ${spreadOf(waits)}`,
      `from sent to the whole new picture: ${spreadOf(timesThere)}`,
      `page ${document.visibilityState}, ${innerWidth} x ${innerHeight}, sharpness ${devicePixelRatio}, memory ${memory}, ${navigator.userAgent}`,
    ].join('\n')))
  }
  function hear(answer: Answer): void {
    switch (answer.kind) {
      case 'scene':
        put(answer)
        return
      case 'card':
        showCard(answer.card)
        return
      case 'still':
        answer.levels.forEach((row, i) => { say('still', i, ...row) })
        say('settled', answer.file, Date.now() - answer.at)
        return
      case 'heard':
        if (answer.file <= lastFromBefore) waitFor(answer.file - firstFile + 1)
        say('got', answer.file, answer.taken, answer.refused)
        return
      case 'numbers':
        numbers(answer.words)
        return
      case 'trouble':
        trouble(answer.words)
    }
  }

  const tell = startWorker(code, hear, trouble)
  const measure = () => { tell({ kind: 'window', ...sizeOf(innerWidth, innerHeight), sharpness: Math.min(2, devicePixelRatio) }) }
  addEventListener('resize', measure)
  addEventListener('mousemove', ({ clientX, clientY }) => { tell({ kind: 'pointed', spot: latest?.isHeard ? pointAt(latest, clientX, clientY) : undefined }) })
  document.documentElement.addEventListener('mouseleave', () => { tell({ kind: 'pointed', spot: undefined }) })
  addEventListener('error', ({ message }) => { trouble(message) })
  window.whereIs = (place, row) => ({ x: left + (latest?.where[(row * places.length + place) * 2] ?? NaN), y: top + (latest?.where[(row * places.length + place) * 2 + 1] ?? NaN) })
  measure()
  setTimeout(() => {
    if (!hasBegun) wait(`Nothing came back from Live yet. If this stays for 20 seconds, close this window and click Panner again. Max: ${maxAtStart}, ${typeof window.max}, outlet ${window.max !== undefined && 'outlet' in window.max ? 'yes' : 'no'}. Trouble: ${troubles.join('; ') || 'none'}.`)
  }, 3000)
  greet()
}

if (typeof document === 'undefined') work()
else page(document.currentScript?.textContent ?? '')
