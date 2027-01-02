// Purple means wide. Where only dry sound played for the last 3 seconds, in a row and the rows beside it, no spot may be purple.
// The judge allows 2% of silent spots to be lit, and purple beside a jumping tone hides in that: a real fault got through.

const [rows, places, lit] = [60, 101, -45]

/**
 * @param {ReturnType<typeof import('./judge.mjs').judgeFrame>} frame
 * @param {ReturnType<typeof import('./judge.mjs').answersFrom>} answers
 * @returns {{ dryRows: number, purple: number }} how many rows could be looked at, and how many spots in them are purple
 */
export function purpleIn({ read, now }, answers) {
  const [dry, wide] = [new Set(), new Set()]
  for (let back = 0; back <= 60; back += 5) {
    const { level, kind } = answers.at(now - back)
    for (let spot = 0; spot < rows * places; spot++) {
      if ((level[spot] ?? NaN) < lit) continue
      const is = kind[spot] ?? NaN
      if (is >= 2) wide.add(Math.floor(spot / places))
      else if (is === 1) dry.add(Math.floor(spot / places))
    }
  }
  let [dryRows, purple] = [0, 0]
  for (const row of dry) {
    if ([row - 1, row, row + 1].some((near) => wide.has(near))) continue
    dryRows++
    for (let spot = row * places; spot < (row + 1) * places; spot++) {
      if (read.kind[spot] === 2 && (read.dB[spot] ?? NaN) > lit + 2 && (read.seen[spot] ?? NaN) >= 1.5) purple++
    }
  }
  return { dryRows, purple }
}
