/**
 * The last answer for each name. It is given again as long as everything it was worked out from is the very same, so it
 * can never be an old one. This is what makes the picture quick enough to follow a slider.
 */
export class Remembered<T> {
  readonly #answers = new Map<string, { readonly from: readonly unknown[]; readonly answer: T }>()

  get(name: string, from: readonly unknown[], work: () => T): T {
    const last = this.#answers.get(name)
    if (last && last.from.length === from.length && last.from.every((one, i) => one === from[i])) return last.answer
    const answer = work()
    this.#answers.set(name, { from, answer })
    return answer
  }
}
