import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { parseSync } from 'vite'
import { describe, expect, it } from 'vitest'

// One word per idea (DESIGN.md "Words"). This reads the interface copy out of the components and fails when a retired
// synonym comes back. Generator text is fiction, where "scene" and "muse" are ordinary words, so those files are skipped.
const RETIRED: [RegExp, string][] = [
  [/(?<![-\w])scenes?(?![-\w])/i, 'thread'],
  [/\bRP (section|space|group|verse)s?\b/i, 'RP'],
  [/\bunsorted\b/i, 'No RP yet'],
  [/\b(your|the) cast\b|\bcast chip/i, 'your characters'],
  [/(?<![-\w{])muses?(?![-\w}])/i, 'character'],
  [/\bqueued\b|\bnext up\b/i, 'on hold'],
  [/\bstale\b/i, 'waiting 14 days or more'],
  [/\bcheck[- ]?ins?\b|\bcheck back\b/i, 'reminder'],
  [/\bparking lot\b/i, 'Notebook'],
  [/\bfaceclaim\b/i, 'Look-alike'],
  [/\bplanner\b/i, 'Character ideas'],
  [/\bwalkthrough\b/i, 'tour'],
]
const SKIP = /PromptDeck|NameGenerator|SavedItems/

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(join(dir, entry.name)) : /\.tsx$/.test(entry.name) && !SKIP.test(entry.name) ? [join(dir, entry.name)] : [])
}

type Node = { type?: string; start?: number; value?: unknown; name?: { name?: string } }
const HIDDEN_PROPS = /^(className|href|id|name|key|data-.*|aria-(controls|labelledby|describedby))$/

/** Text a person can read: JSX text, and any string that looks like words (a space or a capital), minus class names and addresses. */
export function interfaceCopy(source: string): { line: number; text: string }[] {
  const found: { line: number; text: string }[] = []
  const add = (node: Node, text: string) => { if (/[a-z]/i.test(text)) found.push({ line: source.slice(0, node.start).split('\n').length, text: text.trim() }) }
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(visit)
    if (!value || typeof value !== 'object') return
    const node = value as Node
    if (node.type === 'ImportDeclaration' || (node.type === 'JSXAttribute' && HIDDEN_PROPS.test(node.name?.name ?? ''))) return
    const text = node.type === 'TemplateElement' ? (node.value as { cooked: string }).cooked : node.value
    if (node.type === 'JSXText') add(node, String(text))
    else if ((node.type === 'Literal' || node.type === 'TemplateElement') && typeof text === 'string' && /[A-Z ]/.test(text) && !/^[/#.]/.test(text)) add(node, text)
    // {n === 1 ? 'scene' : 'scenes'} as a child is copy too, though it is one lowercase word.
    if (node.type === 'JSXElement') for (const child of (node as { children?: { expression?: Node & { consequent?: Node; alternate?: Node } }[] }).children ?? [])
      if (child.expression?.type === 'ConditionalExpression') for (const side of [child.expression.consequent, child.expression.alternate])
        if (side?.type === 'Literal' && typeof side.value === 'string' && !/[A-Z ]/.test(side.value)) add(side, side.value)
    Object.values(node).forEach(visit)
  }
  visit(parseSync('copy.tsx', source).program)
  return found
}

describe('one vocabulary', () => {
  it('sees text, labels and templates but not class names', () => {
    const copy = interfaceCopy('const a = <p className="scene card" title="A scene">Scenes {`${n} scenes left`}</p>').map(item => item.text)
    expect(copy).toEqual(['A scene', 'Scenes', 'scenes left'])
  })
  it('sees one-word choices such as plurals', () => {
    expect(interfaceCopy("const a = <p>{n} {n === 1 ? 'scene' : 'scenes'}</p>").map(item => item.text)).toEqual(['scene', 'scenes'])
  })
  it('uses no retired term in interface copy', () => {
    const hits = files('src/web').flatMap(path => interfaceCopy(readFileSync(path, 'utf8')).flatMap(({ line, text }) => RETIRED.filter(([term]) => term.test(text)).map(([, use]) => `${path}:${line} use "${use}": ${text.slice(0, 120)}`)))
    expect(hits).toEqual([])
  })
})
