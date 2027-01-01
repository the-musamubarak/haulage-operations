import type { Delivery, ProductCode } from './types'

/** loaded − delivered. Positive is a shortage, negative is an over-delivery. */
export function variance(loadedQty: number, deliveredQty: number) {
  const varianceQty = loadedQty - deliveredQty
  return { varianceQty, variancePct: loadedQty ? +((varianceQty / loadedQty) * 100).toFixed(3) : 0 }
}
/** Uses the raw quantities, not the rounded percentage, so values right on the limit are judged correctly. */
export const isBeyond = (x: Pick<Delivery, 'loadedQty' | 'deliveredQty' | 'product'>, tol: Record<ProductCode, number>) =>
  x.loadedQty > 0 && Math.abs((x.loadedQty - x.deliveredQty) / x.loadedQty) * 100 > tol[x.product]

/**
 * Applies the tolerance that is set now. Runs every time data is read, so a change in Settings reaches every page.
 * A delivery that someone has already reviewed keeps its review status.
 */
export function withTolerance(x: Delivery, tol: Record<ProductCode, number>): Delivery {
  const beyondTolerance = isBeyond(x, tol); let reconciliation = x.reconciliation
  if (beyondTolerance && reconciliation === 'Auto-cleared') reconciliation = 'Pending review'
  if (!beyondTolerance && reconciliation === 'Pending review' && !x.cause) reconciliation = 'Auto-cleared'
  return beyondTolerance === x.beyondTolerance && reconciliation === x.reconciliation ? x : { ...x, beyondTolerance, reconciliation }
}
