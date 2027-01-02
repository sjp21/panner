/** How much room a line of text has, in its own font size. Max wraps what is longer onto the next line. */
export const [inALineOnTheDevice, inALineOfTheList, inTheLineThatSaysWhatIsHeard] = [37, 64, 140]

/** At least as wide as in Arial, and at most one size. */
const widthOf = (letter: string) => (/[ !"'()*,\-./:;I[\\\]`fijlrt|{}]/.test(letter) ? 0.39 : /[a-ln-vx-z0-9#$+<=>?J^_~]/.test(letter) ? 0.585 : /[A-LN-VX-Z&]/.test(letter) ? 0.78 : 1.02)

export function cut(text: string, room: number): string {
  const end = '...'
  let width = 0
  let fits = 0
  for (let i = 0; i < text.length; i++) {
    width += widthOf(text.charAt(i))
    if (width <= room - end.length * widthOf('.')) fits = i + 1
  }
  return width <= room ? text : text.slice(0, fits).replace(/[\ud800-\udbff]$/, '') + end
}
