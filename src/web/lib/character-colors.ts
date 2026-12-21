// Character identity colours (DESIGN.md "Depth and identity"). Stored per character, so they are data like the
// trading-card themes, not CSS tokens. None of them is a turn colour; status is always told by text and shape too.
export const CHARACTER_COLORS = [
  ['#B4583A', 'Terracotta'], ['#A8791F', 'Ochre'], ['#6E7A2E', 'Olive'], ['#2E7D78', 'Teal'],
  ['#3F6FA8', 'Cornflower'], ['#7A5AA8', 'Violet'], ['#B0476E', 'Rose'], ['#5F6B73', 'Slate'],
] as const

// The first palette colour none of the user's own characters uses yet (wraps when all are taken). Never pre-assigned.
export function suggestColor(used: (string | null | undefined)[]) {
  const taken = new Set(used.filter(Boolean).map(color => color!.toUpperCase()))
  return (CHARACTER_COLORS.find(([hex]) => !taken.has(hex)) ?? CHARACTER_COLORS[used.length % CHARACTER_COLORS.length])[0]
}
