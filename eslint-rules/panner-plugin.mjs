/**
 * Custom ESLint rules enforcing panner's architectural and mathematical guardrails.
 * Every rule message explains how to fix the problem (GUARDRAILS.md).
 */

const FORBIDDEN_CORE_GLOBALS = new Map([
  [
    'document',
    "core is pure math and cannot use browser global 'document'. Fix: move DOM/canvas code into src/view instead of adding browser types to src/core/tsconfig.json.",
  ],
  [
    'window',
    "core is pure math and cannot use browser global 'window'. Fix: move browser code into src/view instead of adding browser types to src/core/tsconfig.json.",
  ],
  [
    'LiveAPI',
    "core is pure math and cannot use Max global 'LiveAPI'. Fix: keep all Live/Max calls in src/live and pass plain messages into core.",
  ],
  [
    'Date',
    "core must never read a clock ('Date'). Fix: pass time into core through a 'clock' message (Moment) so the same messages always give the same picture.",
  ],
  [
    'performance',
    "core must never read a clock ('performance'). Fix: pass time into core through a 'clock' message (Moment) so the same messages always give the same picture.",
  ],
])

const FORBIDDEN_ADD_UNITS = new Map([
  ['song dB', 'SongDb'],
  ['LUFS', 'Lufs'],
  ['gain', 'Gain'],
])

const FORBIDDEN_ADD_ALIASES = new Set(['SongDb', 'Lufs', 'Gain'])

function isGlobalReference(identifierNode, context) {
  const parent = identifierNode.parent
  if (!parent) return false

  // Skip non-computed property keys (e.g. obj.Date or { document: 1 })
  if (parent.type === 'MemberExpression' && parent.property === identifierNode && !parent.computed) {
    return false
  }
  if (parent.type === 'Property' && parent.key === identifierNode && !parent.computed) {
    return false
  }
  if (parent.type === 'MethodDefinition' && parent.key === identifierNode && !parent.computed) {
    return false
  }
  if (parent.type === 'PropertyDefinition' && parent.key === identifierNode && !parent.computed) {
    return false
  }
  // Skip type annotations / declarations / imports
  if (
    parent.type === 'VariableDeclarator' &&
    parent.id === identifierNode
  ) {
    return false
  }
  if (
    (parent.type === 'FunctionDeclaration' ||
      parent.type === 'FunctionExpression' ||
      parent.type === 'ClassDeclaration' ||
      parent.type === 'ClassExpression') &&
    parent.id === identifierNode
  ) {
    return false
  }
  if (
    parent.type === 'ImportSpecifier' ||
    parent.type === 'ImportDefaultSpecifier' ||
    parent.type === 'ImportNamespaceSpecifier' ||
    parent.type === 'ExportSpecifier'
  ) {
    return false
  }
  if (
    parent.type === 'TSTypeReference' ||
    parent.type === 'TSPropertySignature' ||
    parent.type === 'TSMethodSignature' ||
    parent.type === 'TSParameterProperty' ||
    parent.type === 'TSTypeParameter' ||
    parent.type === 'TSTypeAliasDeclaration' ||
    parent.type === 'TSInterfaceDeclaration' ||
    parent.type === 'TSEnumMember' ||
    parent.type === 'TSQualifiedName'
  ) {
    return false
  }

  // Check whether a local scope shadows this name
  let scope = context.sourceCode.getScope(identifierNode)
  while (scope && scope.type !== 'global') {
    const variable = scope.set.get(identifierNode.name)
    if (variable && variable.defs.length > 0) {
      return false
    }
    scope = scope.upper
  }
  return true
}

function getPropertyName(memberNode) {
  if (!memberNode.computed && memberNode.property.type === 'Identifier') {
    return memberNode.property.name
  }
  if (memberNode.computed && memberNode.property.type === 'Literal' && typeof memberNode.property.value === 'string') {
    return memberNode.property.value
  }
  if (
    memberNode.computed &&
    memberNode.property.type === 'TemplateLiteral' &&
    memberNode.property.expressions.length === 0 &&
    memberNode.property.quasis.length === 1
  ) {
    return memberNode.property.quasis[0].value.cooked
  }
  return null
}

function findForbiddenAddUnit(type, checker, tsNode, seen = new Set()) {
  if (!type || seen.has(type)) return null
  seen.add(type)

  const aliasName = type.aliasSymbol?.getName()
  if (aliasName && FORBIDDEN_ADD_ALIASES.has(aliasName)) {
    return aliasName
  }

  if (type.isUnion()) {
    for (const part of type.types) {
      const found = findForbiddenAddUnit(part, checker, tsNode, seen)
      if (found) return found
    }
  }

  if (type.isIntersection()) {
    for (const part of type.types) {
      const found = findForbiddenAddUnit(part, checker, tsNode, seen)
      if (found) return found
    }
  }

  for (const prop of type.getProperties()) {
    const propName = prop.getName()
    if (propName.includes('unit')) {
      const propType = checker.getTypeOfSymbolAtLocation(prop, tsNode)
      if (propType && propType.isStringLiteral()) {
        const unitLabel = FORBIDDEN_ADD_UNITS.get(propType.value)
        if (unitLabel) return unitLabel
      }
    }
  }

  return null
}

function isMakeFile(filename) {
  const normalized = filename.replace(/\\/g, '/')
  return normalized.endsWith('/src/core/make.ts') || normalized === 'src/core/make.ts'
}

export const pannerPlugin = {
  meta: {
    name: 'panner',
    version: '0.1.0',
  },
  rules: {
    'no-forbidden-core-globals': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Disallow browser, Max, clock, and random globals in src/core.',
        },
        schema: [],
      },
      create(context) {
        return {
          Identifier(node) {
            const message = FORBIDDEN_CORE_GLOBALS.get(node.name)
            if (!message) return
            if (!isGlobalReference(node, context)) return
            context.report({ node, message })
          },
          MemberExpression(node) {
            const propName = getPropertyName(node)
            if (!propName) return

            // Catch globalThis.document, globalThis.Date, etc.
            if (
              node.object.type === 'Identifier' &&
              (node.object.name === 'globalThis' || node.object.name === 'self') &&
              isGlobalReference(node.object, context)
            ) {
              const message = FORBIDDEN_CORE_GLOBALS.get(propName)
              if (message) {
                context.report({ node, message })
                return
              }
            }

            // Catch Math.random and globalThis.Math.random
            if (propName === 'random') {
              const isMath =
                (node.object.type === 'Identifier' &&
                  node.object.name === 'Math' &&
                  isGlobalReference(node.object, context)) ||
                (node.object.type === 'MemberExpression' &&
                  node.object.object.type === 'Identifier' &&
                  (node.object.object.name === 'globalThis' || node.object.object.name === 'self') &&
                  isGlobalReference(node.object.object, context) &&
                  getPropertyName(node.object) === 'Math')

              if (isMath) {
                context.report({
                  node,
                  message:
                    "core must be deterministic and cannot call 'Math.random'. Fix: remove randomness or pass deterministic inputs into core.",
                })
              }
            }
          },
        }
      },
    },

    'no-add-db-or-gain': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Disallow adding SongDb, Lufs, or Gain values with + or +=.',
        },
        schema: [],
      },
      create(context) {
        const services = context.sourceCode.parserServices
        if (!services || !services.program || !services.esTreeNodeToTSNodeMap) {
          throw new Error('panner/no-add-db-or-gain requires TypeScript type information (parserOptions.project).')
        }
        const checker = services.program.getTypeChecker()

        function checkOperand(exprNode, reportNode, operator) {
          const tsNode = services.esTreeNodeToTSNodeMap.get(exprNode)
          if (!tsNode) return false
          const type = checker.getTypeAtLocation(tsNode)
          const unit = findForbiddenAddUnit(type, checker, tsNode)
          if (!unit) return false

          const message =
            unit === 'Gain'
              ? `Do not add 'Gain' with '${operator}'. Fix: multiply Energy by Gain with '*', or sum linear Energy instead of adding gains.`
              : `Do not add '${unit}' decibels with '${operator}'. Fix: convert decibels to linear Energy before summing, then convert the sum back to dB.`

          context.report({ node: reportNode, message })
          return true
        }

        return {
          BinaryExpression(node) {
            if (node.operator !== '+') return
            if (!checkOperand(node.left, node, '+')) {
              checkOperand(node.right, node, '+')
            }
          },
          AssignmentExpression(node) {
            if (node.operator !== '+=') return
            if (!checkOperand(node.left, node, '+=')) {
              checkOperand(node.right, node, '+=')
            }
          },
        }
      },
    },

    'no-casts-outside-make': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Disallow type casts (as, <Type>value, !) and type predicates (x is Type) outside src/core/make.ts, except as const.',
        },
        schema: [],
      },
      create(context) {
        if (isMakeFile(context.filename)) {
          return {}
        }

        function reportCast(node, kind) {
          context.report({
            node,
            message: `Do not use ${kind} outside src/core/make.ts. Fix: construct branded types inside src/core/make.ts after runtime validation, or narrow with explicit runtime checks (only 'as const' is allowed elsewhere).`,
          })
        }

        return {
          TSAsExpression(node) {
            const isAsConst =
              node.typeAnnotation.type === 'TSTypeReference' &&
              node.typeAnnotation.typeName.type === 'Identifier' &&
              node.typeAnnotation.typeName.name === 'const'
            if (!isAsConst) {
              reportCast(node, "a type cast ('as')")
            }
          },
          TSTypeAssertion(node) {
            reportCast(node, "an angle-bracket type cast ('<Type>value')")
          },
          TSNonNullExpression(node) {
            reportCast(node, "a non-null assertion ('!')")
          },
          TSTypePredicate(node) {
            reportCast(node, "a type predicate ('x is Type')")
          },
        }
      },
    },

    'no-write-to-live': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Keep src/live read-only: ban .set, any .call other than str_for_value, and live.remote~.',
        },
        schema: [],
      },
      create(context) {
        function checkTextForLiveRemote(node, text) {
          if (typeof text === 'string' && text.includes('live.remote~')) {
            context.report({
              node,
              message:
                "src/live is strictly read-only and must never reference 'live.remote~'. Fix: remove 'live.remote~'; the tool only reads from Live and never changes the user's set.",
            })
          }
        }

        return {
          MemberExpression(node) {
            const propName = getPropertyName(node)
            if (propName === 'set') {
              context.report({
                node,
                message:
                  "src/live is strictly read-only and must never use '.set'. Fix: remove this write; the tool only reads from Live and never changes the user's set.",
              })
              return
            }

            if (propName === 'call') {
              const parent = node.parent
              const isAllowedStrForValue =
                parent &&
                parent.type === 'CallExpression' &&
                parent.callee === node &&
                parent.arguments.length >= 1 &&
                parent.arguments[0].type === 'Literal' &&
                parent.arguments[0].value === 'str_for_value'

              if (!isAllowedStrForValue) {
                context.report({
                  node,
                  message:
                    "src/live is strictly read-only and refuses '.call' except '.call(\"str_for_value\", ...)'. Fix: remove this '.call' (which can modify the set) or use a read-only '.get' call.",
                })
              }
            }
          },
          Literal(node) {
            if (typeof node.value === 'string') {
              checkTextForLiveRemote(node, node.value)
            }
          },
          TemplateElement(node) {
            checkTextForLiveRemote(node, node.value.raw)
          },
          Program() {
            for (const comment of context.sourceCode.getAllComments()) {
              if (comment.value.includes('live.remote~')) {
                context.report({
                  loc: comment.loc,
                  message:
                    "src/live is strictly read-only and must never reference 'live.remote~'. Fix: remove 'live.remote~'; the tool only reads from Live and never changes the user's set.",
                })
              }
            }
          },
        }
      },
    },

    'no-suppression-comments': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Disallow @public (which silences knip) and eslint-disable comments.',
        },
        schema: [],
      },
      create(context) {
        return {
          Program() {
            for (const comment of context.sourceCode.getAllComments()) {
              if (/@public\b/.test(comment.value)) {
                context.report({
                  loc: comment.loc,
                  message:
                    "Do not use '@public' comments, which silence the unused-code check (knip). Fix: remove the '@public' tag and either use the export or delete it.",
                })
              }
              if (/\beslint-(?:disable|enable)\b/.test(comment.value)) {
                context.report({
                  loc: comment.loc,
                  message:
                    'Do not switch off lint rules with inline comments (eslint-disable). Fix: resolve the underlying lint error instead of suppressing it.',
                })
              }
            }
          },
        }
      },
    },
  },
}
