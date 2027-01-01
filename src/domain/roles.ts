import type { AppUser, RoleKey } from './types'

type Mod = string
const ALL = '*'
export const ROLES: Record<RoleKey, { label: string; view: Mod[] | typeof ALL; write: Mod[] | typeof ALL; sensitive: boolean }> = {
  superadmin: { label: 'Super Administrator', view: ALL, write: ALL, sensitive: true },
  executive: { label: 'Managing Director / Executive', view: ALL, write: [], sensitive: false },
  risk: { label: 'Operations & Risk Officer', view: ALL, write: ['loss', 'risks', 'incidents', 'actions', 'hsse', 'compliance', 'deliveries', 'faults', 'theft', 'reports'], sensitive: false },
  fleet: { label: 'Fleet Manager', view: ['dashboard', 'operations', 'fleet', 'faults', 'trips', 'maintenance', 'drivers', 'compliance', 'actions', 'notifications', 'reports', 'loss'], write: ['fleet', 'faults', 'maintenance'], sensitive: false },
  dispatch: { label: 'Dispatch Officer', view: ['dashboard', 'operations', 'trips', 'dispatch', 'deliveries', 'fleet', 'notifications'], write: ['trips', 'dispatch'], sensitive: false },
  ops: { label: 'Operations Manager', view: ALL, write: ['trips', 'dispatch', 'deliveries', 'depots', 'actions', 'loss', 'theft'], sensitive: false },
  hsse: { label: 'HSSE Officer', view: ['dashboard', 'operations', 'incidents', 'hsse', 'actions', 'risks', 'compliance', 'faults', 'loss', 'notifications', 'reports'], write: ['incidents', 'hsse', 'actions'], sensitive: false },
  maintenance: { label: 'Maintenance Officer', view: ['dashboard', 'fleet', 'faults', 'maintenance', 'compliance', 'notifications', 'assets'], write: ['faults', 'maintenance', 'assets'], sensitive: false },
  finance: { label: 'Finance Officer', view: ['dashboard', 'deliveries', 'loss', 'maintenance', 'reports', 'compliance', 'notifications', 'kpis'], write: ['deliveries'], sensitive: false },
  hr: { label: 'HR Officer', view: ['dashboard', 'drivers', 'compliance', 'incidents', 'notifications'], write: ['drivers'], sensitive: true },
  staff: { label: 'Departmental Staff', view: ['dashboard', 'submissions', 'notifications'], write: ['submissions'], sensitive: false },
}
const has = (l: Mod[] | typeof ALL, m: Mod) => l === ALL || l.includes(m)
export const mayView = (r: RoleKey, m: Mod) => has(ROLES[r].view, m)
export const mayWrite = (r: RoleKey, m: Mod) => has(ROLES[r].write, m)

/** Checks for the user list: no two people share a name or email, and someone can always manage accounts. */
export function userErrors(x: Record<string, any>, prev: AppUser | undefined, users: AppUser[], me: string): Record<string, string> {
  const e: Record<string, string> = {}; const others = users.filter(u => u.id !== prev?.id); const eq = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  if (others.some(u => eq(u.name, x.name))) e.name = 'Someone already has this name. Add a middle name so the audit log stays clear.'
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.email)) e.email = 'Enter a full email address'; else if (others.some(u => eq(u.email, x.email))) e.email = 'Someone already uses this email'
  if (prev?.id === me && x.status !== 'Active') e.status = 'You cannot disable your own account'
  if (prev?.id === me && x.role !== prev.role) e.role = 'Ask another administrator to change your role'
  return e
}
