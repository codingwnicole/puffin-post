// Planner idea fields, in form order. The API keeps them in one JSON column (character_plans.details).
export const PLAN_DETAIL_FIELDS = { role: 'Role', traits: 'Traits', species: 'Species', age: 'Age', occupation: 'Occupation', location: 'Location', voice: 'Voice', mannerisms: 'Mannerisms', relationships: 'Relationships', backstory: 'Backstory' } as const
export type PlanDetailKey = keyof typeof PLAN_DETAIL_FIELDS
export const PLAN_DETAIL_KEYS = Object.keys(PLAN_DETAIL_FIELDS) as PlanDetailKey[]
