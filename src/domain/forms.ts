/**
 * Every form in the app: its fields, its checks and the values the system fills in.
 * The browser uses this to show problems straight away. The server runs the same code again and has the final say.
 */
import { z } from 'zod'
import { CITY_LIST } from '@/data/geo'
import { fmtNum, lagosDay } from '@/lib/util'
import { DRIVER_LICENCE_DOC, REQUIRED_VEHICLE_DOCS, isActiveTrip } from './eligibility'
import * as rules from './recordRules'
import { ROLES, userErrors } from './roles'
import type * as T from './types'

export interface FieldDef { key: string; label: string; type: 'text' | 'number' | 'date' | 'select' | 'textarea' | 'bool' | /** A spot on the map, written as "latitude, longitude". */ 'place'; options?: (string | { value: string; label: string })[]; required?: boolean; min?: number; max?: number
  /** Whole numbers only. */ int?: boolean; /** Refuse dates after today. */ notFuture?: boolean; /** Names for yes and no. */ yesNo?: [string, string]; /** Only offer this field when creating. */ newOnly?: boolean }
type X = Record<string, any>
export interface FormCtx extends rules.RuleCtx { drivers: T.Driver[]; clients: T.Client[]; users: T.AppUser[] }
interface FormDef { /** Modules whose writers may save this. */ mods: string[]; fields: (c: FormCtx, cur?: any) => FieldDef[]; transform?: (x: X, prev: any, c: FormCtx) => X; validate?: (x: X, prev: any, c: FormCtx) => Record<string, string>; defaults?: X; canDelete?: boolean }

const SEV = ['Low', 'Medium', 'High', 'Critical']
const uniq = (a: string[]) => [...new Set(a)].sort()
const DOC_TYPES: Record<string, string[]> = { Vehicle: REQUIRED_VEHICLE_DOCS, Driver: [DRIVER_LICENCE_DOC], Depot: ['Environmental permit', 'Fire safety certificate'] }

export const FORMS: Partial<Record<string, FormDef>> = {
  vehicles: {
    mods: ['fleet'], canDelete: true,
    defaults: { unit: 'L', products: ['PMS', 'AGO'], driverId: null, gps: 'Online' },
    fields: (c, cur) => [{ key: 'plate', label: 'Registration number', type: 'text', required: true }, { key: 'make', label: 'Make', type: 'text', required: true }, { key: 'model', label: 'Model', type: 'text', required: true },
        { key: 'category', label: 'Category', type: 'select', required: true, options: ['Tanker 6x4', 'LPG bulk carrier', 'CNG trailer'] }, { key: 'capacity', label: 'Capacity (L or kg)', type: 'number', min: 1000, max: 80000 },
        { key: 'depotId', label: 'Assigned depot', type: 'select', required: true, options: c.depots.map(x => ({ value: x.id, label: x.name })) },
        { key: 'driverId', label: 'Assigned driver', type: 'select', options: c.drivers.filter(x => x.id === cur?.driverId || (x.employment === 'Active' && !c.vehicles.some(v => v.driverId === x.id))).map(x => ({ value: x.id, label: `${x.driverNo} ${x.name}` })) },
        { key: 'status', label: 'Status', type: 'select', required: true, options: [...(cur?.status === 'On Trip' ? ['On Trip'] : []), 'Available', 'Under Maintenance', 'Inactive', 'Out of Service', 'Suspended'] },
        { key: 'mileageKm', label: 'Mileage (km)', type: 'number', min: 0 }, { key: 'kmPerLitre', label: 'Fuel efficiency (km/L)', type: 'number', min: 0.5, max: 10 }],
    transform: (x, prev, c) => rules.vehicleRecord(x, prev),
    validate: (x, prev, c) => rules.vehicleErrors(x, prev, c, isActiveTrip),
  },
  trips: {
    mods: ['trips', 'dispatch'], canDelete: true,
    fields: (c, cur) => [{ key: 'vehicleId', label: 'Vehicle', type: 'select', required: true, options: c.vehicles.filter(v => v.status === 'Available' || v.id === cur?.vehicleId).map(v => ({ value: v.id, label: `${v.fleetId} (${v.products.join(', ')}; ${fmtNum(v.capacity)} ${v.unit})` })) },
      { key: 'clientId', label: 'Client', type: 'select', required: true, options: c.clients.map(c => ({ value: c.id, label: c.name })) }, { key: 'destCity', label: 'Destination', type: 'select', required: true, options: CITY_LIST.map(c => c.city) },
      { key: 'product', label: 'Product', type: 'select', required: true, options: ['PMS', 'AGO', 'ATK', 'LPG', 'CNG'] }, { key: 'plannedQty', label: 'Planned quantity (L or kg)', type: 'number', min: 1 }, { key: 'dispatchAt', label: 'Dispatch date', type: 'date', required: true }],
    transform: (x, prev, c) => rules.tripRecord(x, prev, c),
    validate: (x, prev, c) => rules.tripErrors(x, prev, c),
  },
  depots: {
    mods: ['depots'], canDelete: true,
    fields: (c, cur) => [{ key: 'name', label: 'Depot name', type: 'text', required: true }, { key: 'city', label: 'City', type: 'text', required: true }, { key: 'state', label: 'State', type: 'text', required: true }, { key: 'manager', label: 'Manager', type: 'text', required: true }, { key: 'status', label: 'Status', type: 'select', required: true, options: ['Operational', 'Limited', 'Closed'] }, { key: 'place', label: 'Exact location', type: 'place', required: true }],
  },
  drivers: {
    mods: ['drivers'], canDelete: true,
    fields: (c, cur) => [{ key: 'name', label: 'Full name', type: 'text', required: true }, { key: 'phone', label: 'Phone', type: 'text', required: true }, { key: 'licenceNo', label: 'Licence number', type: 'text', required: true }, { key: 'licenceClass', label: 'Licence class', type: 'select', required: true, options: ['E', 'F'] }, { key: 'licenceExpiry', label: 'Licence expiry', type: 'date', required: true },
      { key: 'depotId', label: 'Depot', type: 'select', required: true, options: c.depots.map(x => ({ value: x.id, label: x.city })) }, { key: 'employment', label: 'Employment status', type: 'select', required: true, options: ['Active', 'On leave', 'Suspended', 'Terminated'] }, { key: 'yearsExperience', label: 'Years of experience', type: 'number', min: 0, max: 50 }],
  },
  theft: {
    mods: ['theft'], canDelete: true,
    fields: (c, cur) => [{ key: 'type', label: 'Type', type: 'select', required: true, options: ['Siphoning in transit', 'Unauthorised discharge', 'Seal tampering', 'Armed robbery / hijack', 'Depot loss', 'Short delivery with broken seal'] },
      { key: 'vehicleId', label: 'Vehicle', type: 'select', required: true, options: c.vehicles.map(v => ({ value: v.id, label: `${v.fleetId} (${v.plate})` })) }, { key: 'product', label: 'Product', type: 'select', required: true, options: ['PMS', 'AGO', 'ATK', 'LPG', 'CNG'] },
      { key: 'state', label: 'State of occurrence', type: 'select', required: true, options: uniq(CITY_LIST.map(c => c.state)) }, { key: 'location', label: 'Location description', type: 'text', required: true }, { key: 'place', label: 'Exact spot, if known', type: 'place' }, { key: 'estQty', label: 'Estimated quantity lost', type: 'number', min: 0 },
      { key: 'occurredAt', label: 'Date occurred', type: 'date', required: true, notFuture: true }, { key: 'sealIntact', label: 'Seal when checked', type: 'bool', required: true, yesNo: ['Intact', 'Broken'] }, { key: 'policeReported', label: 'Reported to police', type: 'bool', required: true },
      { key: 'status', label: 'Status', type: 'select', required: true, options: ['Reported', 'Under investigation', 'Substantiated', 'Not substantiated', 'Closed'] }],
    transform: (x, prev, c) => rules.theftRecord(x, prev, c),
  },
  faults: {
    mods: ['faults'], canDelete: true,
    fields: (c, cur) => [{ key: 'vehicleId', label: 'Vehicle', type: 'select', required: true, options: c.vehicles.map(v => ({ value: v.id, label: `${v.fleetId} (${v.plate})` })) }, { key: 'system', label: 'System', type: 'select', required: true, options: ['Engine', 'Brakes', 'Tyres & wheels', 'Transmission', 'Electrical', 'Suspension', 'Steering', 'Cooling', 'Fuel system', 'Tanker valves & pump', 'Lighting', 'GPS / tracker'] },
      { key: 'description', label: 'Description', type: 'text', required: true }, { key: 'severity', label: 'Severity', type: 'select', required: true, options: ['Minor', 'Major', 'Safety-critical'] }, { key: 'status', label: 'Status', type: 'select', required: true, options: ['Reported', 'Diagnosed', 'In repair', 'Fixed', 'Deferred'] },
      { key: 'reportedAt', label: 'Reported on', type: 'date', required: true, notFuture: true }, { key: 'downtimeHours', label: 'Downtime (hours)', type: 'number', min: 0 }, { key: 'repairCost', label: 'Repair cost (₦)', type: 'number', min: 0 }],
    transform: (x, prev, c) => rules.faultRecord(x, prev, c),
  },
  maintenance: {
    mods: ['maintenance'], canDelete: true,
    fields: (c, cur) => [{ key: 'vehicleId', label: 'Vehicle', type: 'select', required: true, options: c.vehicles.map(v => ({ value: v.id, label: `${v.fleetId} (${v.plate})` })) }, { key: 'type', label: 'Type', type: 'select', required: true, options: ['Preventive', 'Corrective', 'Inspection'] }, { key: 'description', label: 'Description', type: 'text', required: true }, { key: 'scheduledAt', label: 'Scheduled date', type: 'date', required: true },
      { key: 'provider', label: 'Service provider', type: 'text', required: true }, { key: 'cost', label: 'Cost (₦)', type: 'number', min: 0 }, { key: 'mileageKm', label: 'Mileage (km)', type: 'number', min: 0 }, { key: 'status', label: 'Status', type: 'select', required: true, options: ['Scheduled', 'In progress', 'Completed'] }, { key: 'nextDueDate', label: 'Next service date', type: 'date', required: true }],
    transform: (x, prev, c) => rules.maintenanceRecord(x, prev, c),
  },
  incidents: {
    mods: ['incidents'], canDelete: true,
    fields: (c, cur) => [{ key: 'title', label: 'Title', type: 'text', required: true }, { key: 'category', label: 'Category', type: 'select', required: true, options: ['Road traffic accident', 'Vehicle breakdown', 'Fuel leakage', 'Product spillage', 'Fire outbreak', 'Cargo loss', 'Theft', 'Route deviation', 'Driver misconduct', 'Delivery discrepancy', 'Security incident', 'Environmental incident', 'Near miss', 'Other operational incident'] },
      { key: 'severity', label: 'Severity', type: 'select', required: true, options: SEV }, { key: 'occurredAt', label: 'Date occurred', type: 'date', required: true, notFuture: true }, { key: 'vehicleId', label: 'Vehicle', type: 'select', required: true, options: c.vehicles.map(v => ({ value: v.id, label: `${v.fleetId} (${v.plate})` })) },
      { key: 'status', label: 'Status', type: 'select', required: true, options: ['Reported', 'Under Review', 'Under Investigation', 'Action Required', 'Resolved', 'Closed'] }, { key: 'place', label: 'Exact spot, if known', type: 'place' }, { key: 'rootCause', label: 'Root cause (if known)', type: 'text' }, { key: 'financialImpact', label: 'Financial impact (₦)', type: 'number', min: 0 }],
    transform: (x, prev, c) => rules.incidentRecord(x, prev, c),
  },
  risks: {
    mods: ['risks'], canDelete: true,
    fields: (c, cur) => [{ key: 'title', label: 'Risk title', type: 'text', required: true }, { key: 'category', label: 'Category', type: 'select', required: true, options: ['Operational risk', 'Fleet risk', 'Transportation risk', 'Driver-related risk', 'HSSE risk', 'Financial risk', 'Compliance risk', 'Security risk', 'Environmental risk', 'Technology and cybersecurity risk', 'Reputational risk', 'Supply-chain risk'] },
      { key: 'department', label: 'Department', type: 'select', required: true, options: ['Fleet', 'Dispatch', 'Operations', 'HSSE', 'Maintenance', 'Finance', 'HR', 'Depot management'] }, { key: 'owner', label: 'Risk owner', type: 'text', required: true },
      { key: 'likelihood', label: 'Likelihood (1–5)', type: 'number', min: 1, max: 5, int: true }, { key: 'impact', label: 'Impact (1–5)', type: 'number', min: 1, max: 5, int: true }, { key: 'controlEffectiveness', label: 'Control effectiveness', type: 'select', required: true, options: ['Ineffective', 'Partially effective', 'Largely effective', 'Effective'] },
      { key: 'residualL', label: 'Residual likelihood (1–5)', type: 'number', min: 1, max: 5, int: true }, { key: 'residualI', label: 'Residual impact (1–5)', type: 'number', min: 1, max: 5, int: true }, { key: 'mitigation', label: 'Mitigation strategy', type: 'textarea' }, { key: 'reviewDate', label: 'Next review date', type: 'date', required: true }, { key: 'status', label: 'Status', type: 'select', required: true, options: ['Open', 'Mitigating', 'Accepted', 'Closed'] }],
    transform: (x, prev, c) => rules.riskRecord(x, c),
  },
  actions: {
    mods: ['actions'], canDelete: true,
    fields: (c, cur) => [{ key: 'description', label: 'Action description', type: 'text', required: true }, { key: 'sourceType', label: 'Source type', type: 'select', required: true, options: ['Incident', 'Risk', 'Theft report', 'Fault', 'Shortage'] }, { key: 'sourceRef', label: 'Source reference', type: 'text', required: true }, { key: 'department', label: 'Department', type: 'select', required: true, options: ['Fleet', 'Dispatch', 'Operations', 'HSSE', 'Maintenance', 'Finance', 'HR', 'Depot management'] },
      { key: 'priority', label: 'Priority', type: 'select', required: true, options: SEV }, { key: 'dueDate', label: 'Due date', type: 'date', required: true }, { key: 'progress', label: 'Progress (%)', type: 'number', min: 0, max: 100 }, { key: 'status', label: 'Status', type: 'select', required: true, options: ['Identified', 'Assigned', 'In Progress', 'Submitted for Review', 'Verified', 'Closed'] }],
    transform: (x, prev, c) => rules.actionRecord(x, prev, c),
  },
  compliance: {
    mods: ['compliance'],
    fields: (c, cur) => [{ key: 'entity', label: 'Applies to', type: 'select', required: true, newOnly: true, options: [...c.vehicles.map(v => ({ value: 'Vehicle:' + v.id, label: `${v.fleetId} (${v.plate})` })), ...c.drivers.map(x => ({ value: 'Driver:' + x.id, label: `${x.driverNo} ${x.name}` })), ...c.depots.map(x => ({ value: 'Depot:' + x.id, label: x.name }))] },
      { key: 'type', label: 'Document type', type: 'select', required: true, newOnly: true, options: Object.values(DOC_TYPES).flat() }, { key: 'issuedAt', label: 'Issue date', type: 'date', required: true }, { key: 'expiresAt', label: 'Expiry date', type: 'date', required: true }, { key: 'owner', label: 'Responsible department', type: 'text', required: true }],
    transform: (x, prev, c) => { if (prev) return x; const { entity, ...rest } = x; const [entityType, entityId] = entity.split(':'); const v = c.vehicles.find(v => v.id === entityId)
      return { ...rest, entityType, entityId, entityLabel: v ? `${v.fleetId} (${v.plate})` : entityType === 'Driver' ? c.drivers.find(d => d.id === entityId)?.name : c.depots.find(p => p.id === entityId)?.name } },
    validate: (x, prev, c) => { const e: Record<string, string> = {}; const et = prev?.entityType ?? x.entity.split(':')[0]; if (x.expiresAt <= x.issuedAt) e.expiresAt = 'Expiry date must be after the issue date'; if (!prev && !DOC_TYPES[et].includes(x.type)) e.type = `A ${et.toLowerCase()} uses: ${DOC_TYPES[et].join(', ')}`; return e },
  },
  users: {
    mods: ['users'],
    fields: (c, cur) => [{ key: 'name', label: 'Full name', type: 'text', required: true }, { key: 'email', label: 'Email', type: 'text', required: true }, { key: 'role', label: 'Role', type: 'select', required: true, options: Object.entries(ROLES).map(([value, r]) => ({ value, label: r.label })) }, { key: 'department', label: 'Department', type: 'text', required: true }, { key: 'status', label: 'Status', type: 'select', required: true, options: ['Active', 'Disabled'] }],
    validate: (x, prev, c) => userErrors(x, prev, c.users, c.userId),
  },
}

/** Reads "9.0765, 7.3986", the way Google Maps copies a point. */
export const readPlace = (v: unknown): { lat: number; lng: number } | null => { const m = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(String(v ?? '')); return m && +m[1] >= 4 && +m[1] <= 14 && +m[2] >= 2.5 && +m[2] <= 15 ? { lat: +m[1], lng: +m[2] } : null }
export const writePlace = (p: { lat: number; lng: number }) => `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`

function schemaFor(fields: FieldDef[], prev: X | undefined) {
  const shape: Record<string, z.ZodTypeAny> = {}
  for (const f of fields) {
    let s: z.ZodTypeAny
    if (f.type === 'number') { let n = z.number({ error: `${f.label} must be a number` }).max(1e11, `${f.label} is too large`); if (f.int) n = n.int(`${f.label} must be a whole number`); if (f.min != null) n = n.min(f.min, `${f.label} must be at least ${f.min}`); if (f.max != null) n = n.max(f.max, `${f.label} must be at most ${f.max}`); s = n }
    else { const t = z.string({ error: `${f.label} is required` }).trim().max(f.type === 'textarea' ? 4000 : 300, `${f.label} is too long`); s = f.required ? t.min(1, `${f.label} is required`) : t }
    if (f.type === 'date') s = (s as z.ZodString).refine(v => !v || (/^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && v >= '1990-01-01' && v <= '2100-01-01'), `${f.label} is not a valid date`).refine(v => !f.notFuture || !v || v <= lagosDay(Date.now()), `${f.label} cannot be in the future`)
    if (f.type === 'place') s = s.refine(v => !v || readPlace(v), 'Use a point in Nigeria, such as 9.07650, 7.39860')
    if (f.type === 'bool') s = s.refine(v => v === 'true' || v === 'false', `${f.label} is required`)
    // A stored choice that is no longer offered may stay, but nobody can newly pick it.
    if (f.type === 'select') { const ok = new Set(f.options!.map(o => (typeof o === 'string' ? o : o.value))); s = s.refine(v => ok.has(v as string) || (!v && !f.required) || (prev && v === (prev[f.key] ?? '')), `${f.label} is not one of the choices`) }
    shape[f.key] = s
  }
  return z.object(shape)
}
export const formFields = (table: string, c: FormCtx, cur?: X) => (FORMS[table]?.fields(c, cur) ?? []).filter(f => !cur || !f.newOnly)
/** What a form shows for a stored record. */
export const formValues = (fields: FieldDef[], r: X): X => Object.fromEntries(fields.map(f => { const v = r[f.key]; return [f.key, f.type === 'date' ? (v ? lagosDay(v) : '') : f.type === 'bool' ? String(!!v) : f.type === 'place' ? ((f.required || r.pinned) && r.lat != null ? writePlace(r as any) : '') : v ?? ''] }))

/** Turns form values into a record ready to save, or into messages by field. Keys that are not on the form are dropped. */
export function checkForm(table: string, values: X, prev: X | undefined, c: FormCtx): { errors: Record<string, string> } | { data: X } {
  const def = FORMS[table]!; const fields = formFields(table, c, prev); const vals: X = { ...values }
  for (const f of fields) if (f.type === 'number') vals[f.key] = vals[f.key] === '' || vals[f.key] == null ? undefined : Number(vals[f.key])
  const res = schemaFor(fields, prev).safeParse(vals)
  if (!res.success) { const errors: Record<string, string> = {}; for (const i of res.error.issues) errors[String(i.path[0])] ??= i.message; return { errors } }
  const data: X = { ...res.data }; const start = prev && formValues(fields, prev)
  for (const f of fields) {
    if (f.type === 'bool') data[f.key] = data[f.key] === 'true'
    // A date that was not touched keeps its stored time of day.
    if (f.type === 'date' && data[f.key]) data[f.key] = prev && data[f.key] === start![f.key] ? prev[f.key] : new Date(data[f.key] + 'T12:00:00Z').toISOString()
  }
  for (const f of fields) if (f.type === 'place') {
    const p = readPlace(data[f.key]), same = prev && data[f.key] === start![f.key]; delete data[f.key]
    // Optional: a cleared pin is removed. Untouched: the stored point keeps its full detail.
    if (f.required) Object.assign(data, same ? { lat: prev.lat, lng: prev.lng } : p); else if (same && prev.pinned) Object.assign(data, { lat: prev.lat, lng: prev.lng, pinned: true }); else if (p) Object.assign(data, p, { pinned: true }); else if (prev?.pinned) Object.assign(data, { lat: undefined, lng: undefined, pinned: false })
  }
  const errors = def.validate?.(data, prev, c) ?? {}; if (Object.keys(errors).length) return { errors }
  return { data: { ...(prev ? {} : def.defaults), ...(def.transform ? def.transform(data, prev, c) : data) } }
}
