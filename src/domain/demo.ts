import type { RoleKey } from './types'
/** Who a visitor can be in the demo. Three, because nobody may approve their own work. */
export const DEMO_ROLES = [
  { role: 'superadmin', label: 'Try as administrator', about: 'Sees everything, including the audit log. Can approve trips and deliveries.' },
  { role: 'ops', label: 'Try as operations manager', about: 'Runs trips, records deliveries and follows up losses and theft.' },
  { role: 'dispatch', label: 'Try as dispatch officer', about: 'Requests trips and sends vehicles out. Sees only what the job needs.' },
] as const satisfies { role: RoleKey; label: string; about: string }[]
