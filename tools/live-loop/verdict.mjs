const tracksInLivesEmptySet = 4

/** @typedef {{ result: 'passed' | 'failed' | 'blocked', why: string }} Verdict */

/**
 * @param {{ run: string, report: string, closedByItself: boolean, crashed?: boolean, wasLocked?: boolean }} seen
 * @returns {Verdict}
 */
export function verdict({ run, report, closedByItself, crashed = false, wasLocked = false }) {
  if (wasLocked) return { result: 'blocked', why: 'The screen was locked during the run.' }
  const [, from, tracks] = /^run (\S+): (\d+) tracks\.$/.exec(report) ?? []
  if (from === undefined) return { result: 'blocked', why: 'No whole report came out of Live.' }
  if (from !== run) return { result: 'blocked', why: `The report is from another run, ${from}.` }
  if (Number(tracks) !== tracksInLivesEmptySet) return { result: 'failed', why: `Live reported ${tracks} tracks, not ${tracksInLivesEmptySet}.` }
  if (!closedByItself) return { result: 'failed', why: 'The report is right, but Live did not close when asked.' }
  if (crashed) return { result: 'passed', why: 'The report is right, and then Live was crashed on purpose.' }
  return { result: 'passed', why: 'The report is right, and Live closed when asked.' }
}
