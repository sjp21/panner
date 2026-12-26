import { ESLintUtils } from '@typescript-eslint/utils'

// The switch-off comments of ESLint, TypeScript and Stryker, and the tags that make knip skip an export.
const silencers = /eslint-(?:disable|enable)[\w-]*|@ts-(?:ignore|expect-error|nocheck)|@(?:public|beta|alias)\b|\bStryker\s+(?:disable|restore)\b/

export const noSilencingComments = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      silenced: 'Delete "{{comment}}" and fix what it hides. Checks are never switched off here.',
    },
  },
  defaultOptions: [],
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const found = silencers.exec(comment.value)
          if (found) context.report({ loc: comment.loc, messageId: 'silenced', data: { comment: found[0] } })
        }
      },
    }
  },
})
