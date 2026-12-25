const MAKE_FILE = /(?:^|\/)src\/core\/make\.ts$/
const CORE = /(?:^|\/)src\/core\//
const LIVE = /(?:^|\/)src\/live\//
const VIEW = /(?:^|\/)src\/view\//

const NEVER_ADDED = new Set(['SongDb', 'Lufs', 'Gain'])

function typeName(context, node) {
  const services = context.sourceCode.parserServices
  if (!services?.program || !services.esTreeNodeToTSNodeMap) return ''
  const checker = services.program.getTypeChecker()
  const tsNode = services.esTreeNodeToTSNodeMap.get(node)
  const type = checker.getTypeAtLocation(tsNode)
  const alias = type.aliasSymbol?.getName()
  if (alias) return alias
  return checker.typeToString(type)
}

const noAddUnits = {
  meta: {
    type: 'problem',
    docs: { description: 'Refuse adding SongDb, Lufs or Gain' },
    schema: [],
    messages: {
      add: 'Do not add {{name}} with + or +=. Add energy, then convert. Song dB, LUFS and gain are not energies.',
    },
  },
  create(context) {
    function check(node, left, right) {
      const leftName = typeName(context, left)
      const rightName = typeName(context, right)
      const name = NEVER_ADDED.has(leftName) ? leftName : NEVER_ADDED.has(rightName) ? rightName : ''
      if (name) context.report({ node, messageId: 'add', data: { name } })
    }
    return {
      BinaryExpression(node) {
        if (node.operator === '+') check(node, node.left, node.right)
      },
      AssignmentExpression(node) {
        if (node.operator === '+=') check(node, node.left, node.right)
      },
    }
  },
}

const noCasts = {
  meta: {
    type: 'problem',
    docs: { description: 'Ban casts except in src/core/make.ts' },
    schema: [],
    messages: {
      cast: 'Do not use {{kind}}. Make the value in src/core/make.ts, which is the only file allowed to brand types. as const is allowed.',
    },
  },
  create(context) {
    const filename = context.filename.replaceAll('\\', '/')
    if (MAKE_FILE.test(filename)) return {}
    return {
      TSAsExpression(node) {
        const ann = node.typeAnnotation
        if (ann.type === 'TSTypeReference' && ann.typeName.type === 'Identifier' && ann.typeName.name === 'const') {
          return
        }
        context.report({ node, messageId: 'cast', data: { kind: '`as`' } })
      },
      TSTypeAssertion(node) {
        context.report({ node, messageId: 'cast', data: { kind: '`<Type>value`' } })
      },
      TSNonNullExpression(node) {
        context.report({ node, messageId: 'cast', data: { kind: '`!`' } })
      },
      TSTypePredicate(node) {
        context.report({ node, messageId: 'cast', data: { kind: 'a type predicate (`x is Type`)' } })
      },
    }
  },
}

const SWITCH_OFF = /@ts-ignore|@ts-expect-error|@ts-nocheck|@public|eslint-disable|eslint-enable/

const noSwitchedOff = {
  meta: {
    type: 'problem',
    docs: { description: 'Ban comments that switch checks off' },
    schema: [],
    messages: {
      off: 'Do not switch a check off with {{text}}. Fix the cause. This project allows no inline config and no @public.',
    },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const text = comment.value
          if (SWITCH_OFF.test(text)) {
            context.report({ loc: comment.loc, messageId: 'off', data: { text: text.trim().split('\n')[0] } })
          }
        }
      },
    }
  },
}

const CORE_BANS = {
  document: 'core cannot use the browser. Remove `document`. Do not add DOM types to src/core.',
  window: 'core cannot use the browser. Remove `window`. Do not add DOM types to src/core.',
  LiveAPI: 'core never talks to Live or Max. Remove `LiveAPI`. Only src/live may use Max names.',
  Date: 'core never reads a clock. Time arrives only in a clock message. Remove `Date`.',
  performance: 'core never reads a clock. Time arrives only in a clock message. Remove `performance`.',
}

const noHostGlobals = {
  meta: {
    type: 'problem',
    docs: { description: 'Keep browser, Max, clock and random out of the wrong folders' },
    schema: [],
    messages: {
      banned: '{{advice}}',
    },
  },
  create(context) {
    const filename = context.filename.replaceAll('\\', '/')
    const inCore = CORE.test(filename)
    const inLive = LIVE.test(filename)
    const inView = VIEW.test(filename)
    if (!inCore && !inLive && !inView) return {}

    function banName(node, name) {
      if (inCore && CORE_BANS[name]) {
        context.report({ node, messageId: 'banned', data: { advice: CORE_BANS[name] } })
        return
      }
      if (inView && name === 'LiveAPI') {
        context.report({
          node,
          messageId: 'banned',
          data: { advice: 'view does not know Max. Remove `LiveAPI`. Only src/live may use Max names.' },
        })
      }
      if (inLive && (name === 'document' || name === 'window')) {
        context.report({
          node,
          messageId: 'banned',
          data: { advice: `live does not know the browser. Remove \`${name}\`. view is the part that draws.` },
        })
      }
    }

    return {
      Identifier(node) {
        const parent = node.parent
        if (!parent) return
        if (parent.type === 'MemberExpression' && parent.property === node && !parent.computed) return
        if (parent.type === 'Property' && parent.key === node && !parent.computed) return
        banName(node, node.name)
      },
      MemberExpression(node) {
        if (!inCore) return
        if (
          node.object.type === 'Identifier' &&
          node.object.name === 'Math' &&
          node.property.type === 'Identifier' &&
          node.property.name === 'random' &&
          !node.computed
        ) {
          context.report({
            node,
            messageId: 'banned',
            data: {
              advice: 'core must give the same output for the same input. Remove `Math.random`.',
            },
          })
        }
        if (
          node.object.type === 'Identifier' &&
          node.object.name === 'performance' &&
          inCore
        ) {
          context.report({
            node,
            messageId: 'banned',
            data: { advice: CORE_BANS.performance },
          })
        }
      },
    }
  },
}

const noLiveWrites = {
  meta: {
    type: 'problem',
    docs: { description: 'live may only read the set' },
    schema: [],
    messages: {
      set: 'live only reads. Do not use `.set`. The tool never changes the set.',
      call: 'live only reads. `.call` may only be `str_for_value`. Any other `.call` can change the set.',
      remote: 'live only reads. Do not use `live.remote~`. It can change the set.',
    },
  },
  create(context) {
    const filename = context.filename.replaceAll('\\', '/')
    if (!LIVE.test(filename)) return {}
    return {
      MemberExpression(node) {
        if (node.computed) return
        if (node.property.type !== 'Identifier') return
        if (node.property.name === 'set') {
          context.report({ node, messageId: 'set' })
        }
        if (node.property.name === 'call') {
          const parent = node.parent
          if (parent?.type === 'CallExpression' && parent.callee === node) {
            const arg = parent.arguments[0]
            if (arg && arg.type === 'Literal' && arg.value === 'str_for_value') return
          }
          context.report({ node, messageId: 'call' })
        }
      },
      Literal(node) {
        if (typeof node.value === 'string' && node.value.includes('live.remote~')) {
          context.report({ node, messageId: 'remote' })
        }
      },
      TemplateElement(node) {
        if (node.value.raw.includes('live.remote~')) {
          context.report({ node, messageId: 'remote' })
        }
      },
    }
  },
}

export default {
  meta: { name: 'panner', version: '1.0.0' },
  rules: {
    'no-add-units': noAddUnits,
    'no-casts': noCasts,
    'no-switched-off': noSwitchedOff,
    'no-host-globals': noHostGlobals,
    'no-live-writes': noLiveWrites,
  },
}
