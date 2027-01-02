import type { RoleKey } from './types'
/** Who a visitor can be in the demo. Three, because nobody may approve their own work. */
export const DEMO_ROLES = [
  { role: 'superadmin', name: 'Administrator', about: 'Sees everything, including the audit log, and can approve trips and deliveries.' },
  { role: 'ops', name: 'Operations manager', about: 'Runs trips, records deliveries and follows up on losses and theft.' },
  { role: 'dispatch', name: 'Dispatch officer', about: 'Requests trips and sends trucks out. Only sees what the job needs.' },
] as const satisfies { role: RoleKey; name: string; about: string }[]
