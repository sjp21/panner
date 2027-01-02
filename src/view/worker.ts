import { lookingFor } from './looking'
import type { Answer, Told } from './scene'

const handOver = (answer: Answer) => (answer.kind === 'scene' ? [answer.pixels.data.buffer, answer.where.buffer, answer.ends.buffer] : [])

/** The worker itself: it runs in the same file as the page, in a thread of its own. */
export function work(): void {
  const hear = lookingFor({ tell: (answer) => { postMessage(answer, { transfer: handOver(answer) }) }, now: () => Date.now(), after: (milliseconds, work) => { setTimeout(work, milliseconds) } })
  addEventListener('message', ({ data }: MessageEvent<Told>) => { hear(data) })
}

/** Starts the worker with the code of this page. */
export function startWorker(code: string, hear: (answer: Answer) => void, trouble: (words: string) => void): (told: Told) => void {
  const worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
  worker.addEventListener('message', ({ data }: MessageEvent<Answer>) => { hear(data) })
  worker.addEventListener('error', ({ message }) => { trouble(`The worker stopped: ${message}`) })
  return (told) => { worker.postMessage(told) }
}
