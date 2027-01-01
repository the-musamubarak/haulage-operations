export type ID = string
interface Base { id: ID; createdAt: string; updatedAt: string; isSample: boolean }

export type ProductCode = 'PMS' | 'AGO' | 'ATK' | 'LPG' | 'CNG'
export interface Product { code: ProductCode; name: string; unit: 'L' | 'kg'; pricePerUnit: number }

export interface Depot extends Base { name: string; city: string; state: string; lat: number; lng: number; manager: string; status: 'Operational' | 'Limited' | 'Closed' }
export interface Client extends Base { name: string; type: 'Retail network' | 'Marketer' | 'Industrial' | 'Aviation' }

export type VehicleStatus = 'Available' | 'On Trip' | 'Under Maintenance' | 'Inactive' | 'Out of Service' | 'Suspended'
export interface Vehicle extends Base {
  fleetId: string; plate: string; make: string; model: string; category: string
  capacity: number; unit: 'L' | 'kg'; products: ProductCode[]; depotId: ID; status: VehicleStatus
  driverId: ID | null; mileageKm: number; kmPerLitre: number; gps: 'Online' | 'Offline' | 'Not fitted'
}
export interface Driver extends Base {
  driverNo: string; name: string; phone: string; licenceNo: string; licenceClass: string
  licenceExpiry: string; depotId: ID; employment: 'Active' | 'On leave' | 'Suspended' | 'Terminated'; yearsExperience: number
}

export type TripStatus = 'Scheduled' | 'Awaiting Approval' | 'Loading' | 'Dispatched' | 'In Transit' | 'Delayed' | 'Delivered' | 'Cancelled' | 'Under Investigation'
export interface Trip extends Base {
  tripNo: string; vehicleId: ID; driverId: ID; depotId: ID; clientId: ID; product: ProductCode
  destCity: string; destState: string; destLat: number; destLng: number; distanceKm: number
  plannedQty: number; dispatchAt: string; expectedArrival: string; actualArrival: string | null
  status: TripStatus; delayReason: string
  loadedQty?: number; requestedBy?: string; approvedBy?: string; approvedById?: ID
  /** Everyone who created or changed the request. None of them may approve it. */ preparedBy?: ID[]; approvedAt?: string; cancelReason?: string
}
export type ShortageCause = 'Metering / temperature' | 'Decanting / ullage' | 'Loading short-fill' | 'Documentation error' | 'Suspected pilferage' | 'Unexplained'
export interface Delivery extends Base {
  deliveryNo: string; tripId: ID; vehicleId: ID; driverId: ID; depotId: ID; clientId: ID; product: ProductCode
  destState: string; route: string; loadedQty: number; deliveredQty: number; varianceQty: number; variancePct: number
  deliveredAt: string; beyondTolerance: boolean
  reconciliation: 'Auto-cleared' | 'Pending review' | 'Explained' | 'Approved' | 'Under investigation'
  cause: ShortageCause | null; explanation: string; recordedBy?: string; recordedById?: ID; approvedBy?: string; approvedById?: ID
}

export type FaultSystem = 'Engine' | 'Brakes' | 'Tyres & wheels' | 'Transmission' | 'Electrical' | 'Suspension' | 'Steering' | 'Cooling' | 'Fuel system' | 'Tanker valves & pump' | 'Lighting' | 'GPS / tracker'
export type FaultSeverity = 'Minor' | 'Major' | 'Safety-critical'
export interface Fault extends Base {
  faultNo: string; vehicleId: ID; driverId: ID | null; tripId: ID | null; depotId: ID
  system: FaultSystem; description: string; severity: FaultSeverity; reportedAt: string
  status: 'Reported' | 'Diagnosed' | 'In repair' | 'Fixed' | 'Deferred'; grounded: boolean
  downtimeHours: number; repairCost: number; fixedAt: string | null
}

export type TheftType = 'Siphoning in transit' | 'Unauthorised discharge' | 'Seal tampering' | 'Armed robbery / hijack' | 'Depot loss' | 'Short delivery with broken seal'
export interface TheftReport extends Base {
  reportNo: string; type: TheftType; vehicleId: ID; driverId: ID | null; tripId: ID | null; depotId: ID
  product: ProductCode; state: string; location: string; lat: number; lng: number; /** True when someone marked the exact spot. Otherwise the point only stands for the state. */ pinned?: boolean
  estQty: number; estValue: number; reportedAt: string; occurredAt: string; sealIntact: boolean; policeReported: boolean
  status: 'Reported' | 'Under investigation' | 'Substantiated' | 'Not substantiated' | 'Closed'; reportedBy: string
}

export type Severity = 'Low' | 'Medium' | 'High' | 'Critical'
export interface Incident extends Base {
  incidentNo: string; title: string; category: string; severity: Severity; occurredAt: string
  vehicleId: ID | null; driverId: ID | null; depotId: ID; state: string; /** Only when someone marked the exact spot. */ lat?: number; lng?: number; pinned?: boolean
  status: 'Reported' | 'Under Review' | 'Under Investigation' | 'Action Required' | 'Resolved' | 'Closed'
  rootCause: string; financialImpact: number
}
export interface Risk extends Base {
  riskNo: string; title: string; category: string; department: string; owner: string
  likelihood: number; impact: number; inherent: number; controlEffectiveness: 'Ineffective' | 'Partially effective' | 'Largely effective' | 'Effective'
  residualL: number; residualI: number; residual: number; level: Severity
  mitigation: string; reviewDate: string; status: 'Open' | 'Mitigating' | 'Accepted' | 'Closed'
}
export interface Action extends Base {
  actionNo: string; description: string; sourceType: 'Incident' | 'Risk' | 'Theft report' | 'Fault' | 'Shortage'; sourceRef: string
  owner: string; department: string; priority: 'Low' | 'Medium' | 'High' | 'Critical'
  assignedAt: string; dueDate: string; progress: number
  status: 'Identified' | 'Assigned' | 'In Progress' | 'Submitted for Review' | 'Verified' | 'Closed'
}
export interface ComplianceDoc extends Base {
  docNo: string; type: string; entityType: 'Vehicle' | 'Driver' | 'Depot'; entityId: ID; entityLabel: string
  issuedAt: string; expiresAt: string; owner: string
}
export interface Maintenance extends Base {
  workNo: string; vehicleId: ID; type: 'Preventive' | 'Corrective' | 'Inspection'; description: string
  scheduledAt: string; doneAt: string | null; provider: string; cost: number; mileageKm: number
  status: 'Scheduled' | 'In progress' | 'Completed' | 'Overdue'; nextDueDate: string
}
export interface AppUser extends Base { name: string; email: string; role: RoleKey; department: string; status: 'Active' | 'Disabled'; /** Whether the person can sign in yet. Set by the server. */ access?: 'Ready' | 'Link created' }
export interface Notification extends Base { type: string; title: string; body: string; severity: Severity; read: boolean; link: string }
export interface AuditLog extends Base { actor: string; action: string; entity: string; entityId: string; detail: string }

export type RoleKey = 'superadmin' | 'executive' | 'risk' | 'fleet' | 'dispatch' | 'ops' | 'hsse' | 'maintenance' | 'finance' | 'hr' | 'staff'
