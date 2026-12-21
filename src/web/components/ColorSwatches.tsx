import type { CSSProperties } from 'react'
import { CHARACTER_COLORS } from '../lib/character-colors'

// Radio swatches for a character's colour. Each swatch is named, so the choice never depends on seeing colour.
export default function ColorSwatches({ name, value, disabled, onChange, legend = 'Colour' }: { name: string; value: string | null; disabled?: boolean; onChange: (hex: string) => void; legend?: string }) {
  return <fieldset className="rd-swatches">
    <legend>{legend}</legend>
    {CHARACTER_COLORS.map(([hex, label]) => <label key={hex} className="rd-swatch" title={label} style={{ '--cc': hex } as CSSProperties}>
      <input type="radio" name={name} value={hex} checked={value?.toUpperCase() === hex} disabled={disabled} onChange={() => onChange(hex)} />
      <span className="visually-hidden">{label}</span>
    </label>)}
  </fieldset>
}
