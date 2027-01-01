// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import type { Data } from '@/data/DataContext'
import { generate } from '../../server/seed'
import { PRESETS } from '@/config/presets'
import { DEFAULT_SETTINGS } from '@/config/settings'
import { buckets, buildDashboard, buildLoss } from '@/services/analytics'
import { buildAlerts } from '@/services/exceptions'
import { currentDocs, deliveryStats, overdueServices, priceAt, rateRange, vehicleHoursPct } from '@/domain/metrics'
import { userErrors } from '@/domain/roles'
import { DAY, HOUR, iso, lagosDay, toCSV } from '@/lib/util'
import type { Delivery, Maintenance, Trip, Vehicle } from '@/domain/types'

let d: Data
beforeAll(() => { const g = generate(PRESETS[1]); const name = (rows: { id: string }[], k: string) => (id?: string | null) => (rows.find(r => r.id === id) as any)?.[k] ?? '—'
  d = { ...g, settings: DEFAULT_SETTINGS, now: Date.now(), lookup: { depot: name(g.depots, 'city'), vehicle: name(g.vehicles, 'fleetId'), driver: name(g.drivers, 'name'), client: name(g.clients, 'name') } } })
const add = (a: number[]) => a.reduce((x, y) => x + y, 0)

describe('charts', () => {
  it.each([30, 90, 180, 365])('the bars for %i days add up to the headline figures, for the company and for one depot', days => {
    for (const depotId of ['all', d.depots[0].id]) {
      const { kpi: k, series: s } = buildDashboard(d, { days, depotId }); const t = (f: 'deliveries' | 'shortages' | 'shortageNaira' | 'faults' | 'theft' | 'theftNaira') => add(s.map(x => x[f]))
      expect([t('deliveries'), t('shortages'), t('faults'), t('theft')]).toEqual([k.deliveries, k.shortages, k.faultsInPeriod, k.theftReports])
      expect(Math.abs(t('shortageNaira') - k.shortageValue)).toBeLessThan(s.length); expect(t('theftNaira')).toBe(k.theftValue)
    }
  })
  it.each([30, 90, 180, 365])('the %i-day periods have no gaps and cover the whole window', days => {
    const now = Date.UTC(2027, 0, 1, 9); const b = buckets(days, now); expect(b[0].from).toBe(now - days * DAY); expect(b.at(-1)!.to).toBeGreaterThan(now)
    b.slice(1).forEach((x, i) => expect(x.from).toBe(b[i].to))
  })
  it('uses Lagos months, and leaves a gap instead of 0% when nothing was delivered', () => {
    const b = buckets(180, Date.UTC(2026, 11, 31, 23, 30)); expect(b.at(-1)).toMatchObject({ label: 'Jan 27*', from: Date.UTC(2026, 11, 31, 23) }); expect(lagosDay('2026-12-31T23:30:00Z')).toBe('2027-01-01')
    const none = buildDashboard({ ...d, deliveries: [] }, { days: 30, depotId: 'all' }); expect(none.kpi.onTimeRate).toBeNull(); expect(none.series.every(x => x.onTimePct === null && x.shortageRate === null)).toBe(true)
  })
})

describe('definitions', () => {
  const row = (x: Partial<Delivery>) => ({ product: 'PMS', deliveredAt: '2026-06-01T10:00:00Z', tripId: '', reconciliation: 'Auto-cleared', beyondTolerance: true, ...x }) as Delivery
  it('an over-delivery never hides a shortage, and normal variance is separate', () => {
    const s = deliveryStats([row({ varianceQty: 1000 }), row({ varianceQty: -5000 }), row({ varianceQty: 100, beyondTolerance: false })], new Map(), DEFAULT_SETTINGS.prices)
    expect([s.shortValue, s.overValue, s.normalValue, s.short.length, s.over.length]).toEqual([900_000, 4_500_000, 90_000, 1, 1])
  })
  it('each delivery uses the price of its own day', () => {
    const p = [{ product: 'PMS' as const, from: '2026-01-01', price: 900 }, { product: 'PMS' as const, from: '2026-07-01', price: 1000 }]
    expect(['2025-05-01T00:00:00Z', '2026-06-30T22:59:00Z', '2026-06-30T23:00:00Z'].map(t => priceAt('PMS', t, p))).toEqual([900, 900, 1000])
  })
  it('an overdue service comes from its date, and a newer service clears it', () => {
    const v = { id: 'v', status: 'Available' } as Vehicle, now = Date.now(); const m = (x: Partial<Maintenance>) => ({ vehicleId: 'v', type: 'Preventive', status: 'Completed', scheduledAt: iso(now), ...x }) as Maintenance
    const old = m({ id: 'a', doneAt: iso(now - 200 * DAY), nextDueDate: iso(now - 80 * DAY) })
    expect(overdueServices({ vehicles: [v], maintenance: [old] }, now)).toHaveLength(1); expect(overdueServices({ vehicles: [v], maintenance: [old, m({ id: 'b', doneAt: iso(now - DAY), nextDueDate: iso(now + 99 * DAY) })] }, now)).toHaveLength(0)
    expect(overdueServices({ vehicles: [v], maintenance: [old, m({ id: 'c', doneAt: null, status: 'Scheduled', nextDueDate: iso(now + 99 * DAY) })] }, now)).toHaveLength(1)
  })
  it('the same count appears on the dashboard and in the alerts', () => {
    for (const depotId of ['all', d.depots[1].id]) {
      const k = buildDashboard(d, { days: 90, depotId }).kpi; const a = buildAlerts(d).filter(a => depotId === 'all' || a.depotId === depotId); const n = (t: string) => a.filter(x => x.type === t).length
      expect(n('PM overdue')).toBe(k.overdueService); expect(n('Fuel theft report open')).toBe(depotId === 'all' ? d.theft.filter(t => ['Reported', 'Under investigation'].includes(t.status)).length : d.theft.filter(t => t.depotId === depotId && ['Reported', 'Under investigation'].includes(t.status)).length)
    }
    const c = d.compliance[0]; expect(currentDocs({ ...d, compliance: [{ ...c, id: 'old', expiresAt: '2020-01-01T00:00:00Z' }, c] }).filter(x => x.entityId === c.entityId && x.type === c.type).map(x => x.id)).toEqual([c.id].filter(() => currentDocs(d).some(x => x.id === c.id)))
  })
  it('overlapping trips count once in vehicle hours', () => {
    const now = Date.now(), t = (a: number, b: number) => ({ vehicleId: 'v', status: 'Delivered', dispatchAt: iso(now - a * HOUR), actualArrival: iso(now - b * HOUR) }) as Trip
    expect(vehicleHoursPct([{ id: 'v', status: 'Available' } as Vehicle], [t(10, 5), t(8, 4), t(200, 99)], now - 100 * HOUR, now)).toBeCloseTo(7)
  })
  it('ranges are honest about small numbers, and drivers need real evidence', () => {
    expect(rateRange(3, 16).map(Math.round)).toEqual([7, 43]); expect(rateRange(0, 0)).toEqual([0, 0])
    const L = buildLoss(d, { days: 365, depotId: 'all' }); expect(L.drivers.length).toBeGreaterThan(0); for (const r of L.drivers) { expect(r.k).toBeGreaterThanOrEqual(3); expect(r.k).toBeGreaterThan(r.expected) }
    for (const r of L.routes) expect(r.k).toBeGreaterThanOrEqual(2); expect(L.mismatched).toHaveLength(0)
  })
})

describe('CSV', () => {
  it('opens safely in Excel', () => {
    const t = toCSV([{ A: '=1+1', B: ' -2+3', C: '+234', D: '@x', E: -5, F: null, G: '—', H: true, I: '2026-12-31T23:30:00.000Z', J: 'a "b", c\r\nd', K: 'Kano → Jos ₦' }])
    expect(t.startsWith('\uFEFF')).toBe(true); expect(t.split('\r\n')[1] + '\r\n' + t.split('\r\n')[2]).toBe(`'=1+1,' -2+3,'+234,'@x,-5,,,Yes,2027-01-01 00:30,"a ""b"", c\r\nd",Kano → Jos ₦`)
  })
})

describe('accounts', () => {
  it('no shared names or emails, and nobody can lock themselves out', () => {
    const [a, b] = d.users; expect(userErrors({ ...b, name: a.name.toUpperCase(), email: a.email }, b, d.users, a.id)).toMatchObject({ name: expect.any(String), email: expect.any(String) })
    expect(userErrors({ ...a, status: 'Disabled', role: 'staff' }, a, d.users, a.id)).toMatchObject({ status: expect.any(String), role: expect.any(String) }); expect(userErrors({ ...b }, b, d.users, a.id)).toEqual({})
  })
})
