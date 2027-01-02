const longestAtOnce = 8
const restForEachMillisecond = 0.5

type Wake = (milliseconds: number, work: () => void) => void
export function plannerFor(now: () => number, wakeOnce: Wake, run: (work: () => void) => void) {
  const planned: { readonly at: number; readonly work: () => void }[] = []
  let restsUntil = 0
  let isRunning = false

  function wake(): void {
    const [first] = planned
    if (first && !isRunning) wakeOnce(Math.max(1, first.at - now(), restsUntil - now()), runWhatIsDue)
  }
  function runWhatIsDue(): void {
    const from = now()
    isRunning = true
    for (let first = planned[0]; first && first.at <= now() && now() - from < longestAtOnce; first = planned[0]) {
      planned.shift()
      run(first.work)
    }
    isRunning = false
    restsUntil = now() + (now() - from) * restForEachMillisecond
    wake()
  }

  return (milliseconds: number, work: () => void): void => {
    const at = now() + milliseconds
    let i = planned.length
    while (i > 0 && (planned[i - 1]?.at ?? 0) > at) i--
    planned.splice(i, 0, { at, work })
    if (i === 0) wake()
  }
}
