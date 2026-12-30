import type { BadgeStyle, LetterDress, MessageCarrier, SiteWorld } from './character-site'

export interface WorldWords {
  label: string; factsTitle: string; facts: string[]; nowTitle: string; now: string[]; pocketsTitle: string; momentsTitle: string
  carrier: MessageCarrier; dress: LetterDress; badge: BadgeStyle
}

const world = (label: string, facts: string[], now: string[], pocketsTitle: string, momentsTitle: string, carrier: MessageCarrier, dress: LetterDress, badge: BadgeStyle): WorldWords =>
  ({ label, factsTitle: 'At a glance', facts, nowTitle: 'Right now', now, pocketsTitle, momentsTitle, carrier, dress, badge })

/** Words for new pieces only. A saved site keeps its own copy, so editing this never changes it. */
export const WORLDS: Record<SiteWorld, WorldWords> = {
  everyday: world('Everyday', ['Age', 'Job', 'Lives in'], ['Mood', 'Listening to', 'Wearing'], 'In their bag', 'Moments', 'phone', 'envelope', 'candy'),
  fantasy: world('Fantasy', ['Species', 'House', 'Sworn to'], ['Travelling to', 'Carrying', 'Hiding'], 'In their satchel', 'Chronicle', 'mirror', 'scroll', 'crest'),
  scifi: world('Science fiction', ['Homeworld', 'Ship', 'Rank'], ['Location', 'Running on', 'Avoiding'], 'Kit', 'Log', 'comms', 'datafile', 'plate'),
  period: world('Period', ['Title', 'Residence', 'Prospects'], ['Reading', 'Expecting', 'Pretending'], 'In their reticule', 'Events of note', 'letters', 'sealed', 'ink'),
  mystery: world('Mystery and horror', ['Last seen', 'Known for', 'Never mentions'], ['Following', 'Avoiding', 'Dreaming of'], 'Personal effects', 'Timeline', 'telegram', 'telegram', 'ink'),
  other: world('Something else', ['Name', 'From', 'Known for'], ['Thinking about', 'Carrying', 'Wanting'], 'Pockets', 'Moments', 'notes', 'envelope', 'ink'),
}
