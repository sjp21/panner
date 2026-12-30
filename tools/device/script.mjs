// Turns src/live into the one script that Max runs.
import { build } from 'esbuild'
import ts from 'typescript'

/** What the patch asks of the script, by name. See patch.mjs. */
const callsOfTheTool = ['bang', 'notifydeleted', 'savereport']

/** What src/live/index.ts hands out. */
/** @param {string} entry */
async function offered(entry) {
  const { metafile } = await build({ entryPoints: [`${entry}.ts`], bundle: true, write: false, metafile: true, format: 'esm' })
  return Object.values(metafile.outputs).flatMap(({ exports }) => exports).sort()
}

/**
 * Max runs JavaScript from 2010, and calls what it wants by name. So everything becomes one old-fashioned file, with a
 * plain function for each of those names.
 * @param {string} [entry] @param {readonly string[]} [calls]
 * @returns {Promise<string>}
 */
export async function script(entry = 'src/live/index', calls = callsOfTheTool) {
  const names = await offered(entry)
  if (names.join() !== calls.join()) throw new Error(`${entry}.ts hands out ${names.join(', ')}, and the patch calls ${calls.join(', ')}.`)
  const { outputFiles: [file] } = await build({
    stdin: { contents: `import { ${calls.join(', ')} } from './${entry}'\n${calls.map((name) => `forMax.${name} = ${name}`).join('\n')}`, resolveDir: '.' },
    bundle: true, write: false, format: 'iife', target: 'es2020', charset: 'utf8',
    // Max's own names, such as autowatch, may not exist yet when they get a value. Strict code would stop there.
    tsconfigRaw: { compilerOptions: { alwaysStrict: false } },
  })
  if (!file) throw new Error('Nothing came out of the script.')
  const functions = calls.map((name) => `function ${name}() { forMax.${name}.apply(null, arguments); }`).join('\n')
  const { outputText, diagnostics = [] } = ts.transpileModule(`var forMax = {};\n${file.text}\n${functions}\n`, {
    reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES5, module: ts.ModuleKind.ESNext, alwaysStrict: false },
  })
  if (diagnostics.length > 0) throw new Error(diagnostics.map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, '\n')).join('\n'))
  return outputText
}
