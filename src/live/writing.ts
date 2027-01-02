import type { InNumbers } from './in-numbers'

const longestTurn = 6

type OpenFile = { readonly add: (text: InNumbers) => void; readonly close: () => void }
type Around = { readonly now: () => number; readonly after: (milliseconds: number, work: () => void) => void; readonly startFile: (name: string) => OpenFile }
type Ends = { readonly isOver: () => boolean; readonly written: () => void; readonly failed: () => void }

/** Writes files in short turns, because Live waits while the script works. */
export type Writer = ReturnType<typeof writerWith>
export function writerWith({ now, after, startFile }: Around) {
  const cost = { total: 0, files: 0, longest: 0 }
  function write(name: string, pieces: readonly InNumbers[], { isOver, written, failed }: Ends): void {
    let piece = 0
    let open: OpenFile | undefined
    function writeForAWhile(from: number): void {
      open = open ?? startFile(name)
      for (let text = pieces[piece]; text && now() - from < longestTurn; text = pieces[piece]) {
        open.add(text)
        piece++
      }
      if (piece === pieces.length) open.close()
    }
    function inTurns(): void {
      if (isOver()) {
        open?.close()
        return
      }
      const from = now()
      try {
        writeForAWhile(from)
      } catch (problem) {
        failed()
        throw problem
      }
      const took = now() - from
      cost.total += took
      cost.longest = Math.max(cost.longest, took)
      if (piece < pieces.length) {
        after(1, inTurns)
        return
      }
      cost.files++
      written()
    }
    inTurns()
  }
  return { cost, write }
}
