import type { TripStatus } from './types'
export const TRANSITIONS: Record<TripStatus, TripStatus[]> = {
  Scheduled: ['Loading', 'Cancelled'], 'Awaiting Approval': ['Loading', 'Cancelled'], Loading: ['Dispatched', 'Cancelled'], Dispatched: ['In Transit', 'Cancelled'],
  'In Transit': ['Delayed', 'Delivered'], Delayed: ['In Transit', 'Delivered'], 'Under Investigation': ['Delivered'], Delivered: [], Cancelled: [],
}
