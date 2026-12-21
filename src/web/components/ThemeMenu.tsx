import { useState } from 'react'
import { applyThemePreference, DESK_THEMES, readThemePreference, saveThemePreference, type ThemePreference } from '../lib/theme'

export default function ThemeMenu() {
  const [preference, setPreference] = useState(readThemePreference)
  function change(next: ThemePreference) {
    if (next.desk === 'meadow') delete next.desk
    if (!next.motion) delete next.motion
    if (!next.density) delete next.density
    setPreference(next)
    saveThemePreference(next)
    applyThemePreference(next) // main.tsx re-reads storage when the system theme changes
  }

  return (
    <fieldset className="theme-menu">
      <legend>Make yourself at home</legend>
      <label>Theme
        <select value={preference.mode} onChange={event => change({ ...preference, mode: event.target.value as ThemePreference['mode'] })}>
          <option value="system">Use system</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
      <fieldset className="desk-themes">
        <legend>Desk theme</legend>
        {DESK_THEMES.map(([id, label]) => (
          <label key={id} className="desk-theme">
            <input type="radio" name="desk-theme" value={id} checked={(preference.desk ?? 'meadow') === id} onChange={() => change({ ...preference, desk: id })} />
            <span className="desk-swatch" data-desk-swatch={id} aria-hidden="true" />
            {label}
          </label>
        ))}
      </fieldset>
      <fieldset className="desk-themes">
        <legend>Motion</legend>
        {([[undefined, 'Full'], ['gentle', 'Gentle'], ['off', 'Off']] as const).map(([id, label]) => (
          <label key={label} className="desk-theme">
            <input type="radio" name="motion" checked={preference.motion === id} onChange={() => change({ ...preference, motion: id })} />
            {label}
          </label>
        ))}
        <p className="field-help">Gentle keeps small fades and drops tilt, cascades and the wheel spin. Your device's reduce-motion setting always wins.</p>
      </fieldset>
      <fieldset className="desk-themes">
        <legend>Density</legend>
        {([[undefined, 'Cozy'], ['compact', 'Compact']] as const).map(([id, label]) => (
          <label key={label} className="desk-theme">
            <input type="radio" name="density" checked={preference.density === id} onChange={() => change({ ...preference, density: id })} />
            {label}
          </label>
        ))}
      </fieldset>
    </fieldset>
  )
}
