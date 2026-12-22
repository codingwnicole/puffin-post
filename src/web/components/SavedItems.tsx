import type { WritingItem } from '../lib/writing-items'

// A writer's saved list (favourites, recent, their own items) inside a disclosure, with copy and remove on each row.
export function SavedItems<P extends { text: string }>({ title, items, empty, copy, remove, children }: { title: string; items: WritingItem<P>[]; empty: string; copy: (value: string, message: string) => void; remove: (item: WritingItem<P>) => void; children?: React.ReactNode }) {
  return <details className="rd-saved-items"><summary>{title} ({items.length})</summary>
    {children}
    {items.length ? <ul>{items.map(item => <li key={item.id}><span>{item.payload.text}</span><button type="button" className="text-button" onClick={() => copy(item.payload.text, 'Copied.')}>Copy</button><button type="button" className="text-button" onClick={() => remove(item)}>Remove</button></li>)}</ul> : <p className="field-help">{empty}</p>}
  </details>
}
