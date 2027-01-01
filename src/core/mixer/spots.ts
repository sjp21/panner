import type { Energy, Place, Row } from '../units'
import type { Mix } from './mixdown'
import { Total } from './sound'

/** How much there is at each spot, with everything nearby added up, in the bar where that is most: DESIGN.md, "Level at a spot". */
export class Spots {
  readonly #loudest = new Total()

  constructor(bars: readonly Mix[]) {
    for (const bar of bars) this.#loudest.raiseTo(bar.nearby())
  }
  at(row: Row, place: Place): Energy { return this.#loudest.at(row, place) }
  isSilent(): boolean { return this.#loudest.loudest() === 0 }
}
