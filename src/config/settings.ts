import type { ProductCode, Severity } from '@/domain/types'

/** Defaults are PLACEHOLDERS pending the company's own policy / contract terms. Editable in Settings. */
export interface AppSettings {
  shortageTolerancePct: Record<ProductCode, number>
  riskBands: { lowMax: number; mediumMax: number; highMax: number }
  licenceWarnDays: number
  minDeliveriesForWatchlist: number
  /** Price per litre or kg, from a date. Past deliveries keep the price of their own day. */
  prices: PriceRow[]
}
export interface PriceRow { product: ProductCode; from: string; price: number }
export const PRODUCTS: Record<ProductCode, { name: string; unit: 'L' | 'kg'; price: number }> = {
  PMS: { name: 'Petrol (PMS)', unit: 'L', price: 900 },
  AGO: { name: 'Diesel (AGO)', unit: 'L', price: 1300 },
  ATK: { name: 'Jet fuel (ATK)', unit: 'L', price: 1100 },
  LPG: { name: 'LPG', unit: 'kg', price: 1200 },
  CNG: { name: 'CNG', unit: 'kg', price: 350 },
}
export const DEFAULT_SETTINGS: AppSettings = {
  shortageTolerancePct: { PMS: 0.5, AGO: 0.5, ATK: 0.5, LPG: 1.0, CNG: 1.0 },
  riskBands: { lowMax: 4, mediumMax: 9, highMax: 16 },
  licenceWarnDays: 60,
  minDeliveriesForWatchlist: 12,
  prices: (Object.keys(PRODUCTS) as ProductCode[]).map(product => ({ product, from: '2020-01-01', price: PRODUCTS[product].price })),
}
export function settingsErrors(s: AppSettings): string[] {
  const e: string[] = []; const { lowMax: l, mediumMax: m, highMax: h } = s.riskBands
  for (const [p, v] of Object.entries(s.shortageTolerancePct)) if (!(v >= 0 && v <= 10)) e.push(`${p} tolerance must be between 0 and 10%`)
  if (![l, m, h].every(Number.isInteger) || !(1 <= l && l < m && m < h && h < 25)) e.push('Risk bands must be whole numbers that go up, between 1 and 24')
  if (!(Number.isInteger(s.licenceWarnDays) && s.licenceWarnDays >= 1 && s.licenceWarnDays <= 365)) e.push('Licence warning must be 1 to 365 days')
  if (!(Number.isInteger(s.minDeliveriesForWatchlist) && s.minDeliveriesForWatchlist >= 1)) e.push('Minimum deliveries must be 1 or more')
  for (const p of Object.keys(PRODUCTS)) if (!s.prices.some(r => r.product === p)) e.push(`${p} needs at least one price`)
  if (s.prices.some(r => !(r.price > 0) || !/^\d{4}-\d\d-\d\d$/.test(r.from))) e.push('Every price needs a start date and an amount above zero')
  if (new Set(s.prices.map(r => r.product + r.from)).size !== s.prices.length) e.push('A product can only have one price from the same date')
  return e
}
export function riskLevel(score: number, b = DEFAULT_SETTINGS.riskBands): Severity {
  return score <= b.lowMax ? 'Low' : score <= b.mediumMax ? 'Medium' : score <= b.highMax ? 'High' : 'Critical'
}
