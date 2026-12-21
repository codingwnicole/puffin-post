import { TAG_FORMATS, saveTagFormat, type TagFormat } from '../lib/tag-format'

export function TagFormatSelect({ value, onChange }: { value: TagFormat; onChange: (format: TagFormat) => void }) {
  return <label className="rd-field">Tag style<select value={value} onChange={event => { const next = event.target.value as TagFormat; saveTagFormat(next); onChange(next) }}>{TAG_FORMATS.map(format => <option key={format.id} value={format.id}>{format.label}</option>)}</select></label>
}
