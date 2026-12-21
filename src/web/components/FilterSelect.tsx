// A writing-tool filter whose options that would leave nothing to draw are disabled, with the reason in the option text
// (native <select> options can't carry tooltips, and the text is read out by screen readers).
export function FilterSelect({ label, value, options, counts, onChange, any = true }: { label: string; value: string; options: [string, string][]; counts: Map<string, number>; onChange: (value: string) => void; any?: boolean }) {
  return <label>{label}<select value={value} onChange={event => onChange(event.target.value)}>
    {any && <option value="">Any</option>}
    {options.map(([option, name]) => { const empty = counts.get(option) === 0 && option !== value; return <option key={option} value={option} disabled={empty}>{empty ? `${name} (none with your other filters yet)` : name}</option> })}
  </select></label>
}
