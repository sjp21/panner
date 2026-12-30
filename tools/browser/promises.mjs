// Every part of WALKTHROUGHS.md needs a browser test, in a `test.describe` with the same title, or a line here that says
// why it has none. tools/browser/reporter.mjs checks that. Take a line away when its test is written.

const later = 'not built yet'
/** @type {Readonly<Record<string, string>>} */
export const without = {
  '2. Hearing a section': later,
  '4. Editing a clip': later,
  '5. Seeing one track with its reverb': later,
  '9. Placing a new part': later,
  '10. A group with effects': later,
  '11. Closing the set': 'only Live can show this',
  'While you move a pan': later,
  'Details': later,
  'Known limits': 'what the tool does not do',
}
