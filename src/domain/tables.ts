import type * as T from './types'
export interface Tables {
  depots: T.Depot; clients: T.Client; vehicles: T.Vehicle; drivers: T.Driver; trips: T.Trip; deliveries: T.Delivery; faults: T.Fault; theft: T.TheftReport
  incidents: T.Incident; risks: T.Risk; actions: T.Action; compliance: T.ComplianceDoc; maintenance: T.Maintenance; users: T.AppUser; audit: T.AuditLog
}
export type TableName = keyof Tables
export const TABLES: TableName[] = ['depots', 'clients', 'vehicles', 'drivers', 'trips', 'deliveries', 'faults', 'theft', 'incidents', 'risks', 'actions', 'compliance', 'maintenance', 'users', 'audit']
