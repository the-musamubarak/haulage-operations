import { useState } from 'react'
import { Button, FormRow, Input, Modal, Select, useToast } from '@/components/ui'
import { useData } from '@/data/DataContext'
import { cancelTrip, closeInvestigation, dispatchTrip, moveTrip, recordDelivery } from '@/data/api'
import { TRANSITIONS } from '@/domain/tripStates'
import { fmtDateTime, fmtNum } from '@/lib/util'
import type { Trip, TripStatus } from '@/domain/types'

const LABEL: Partial<Record<TripStatus, string>> = { Dispatched: 'Loaded and dispatched', 'In Transit': 'In transit', Delayed: 'Delayed', Delivered: 'Delivered', Cancelled: 'Cancel trip' }
/** Lagos time is UTC+1 all year, whatever the time zone of the computer. */
const toInput = (ms: number) => new Date(ms + 3_600_000).toISOString().slice(0, 16)
const fromInput = (s: string) => (s ? s + ':00+01:00' : '')

export function TripStep({ trip: t, onClose }: { trip: Trip; onClose: () => void }) {
  const d = useData(); const toast = useToast(); const v = d.vehicles.find(x => x.id === t.vehicleId); const unit = v?.unit ?? 'L'; const probe = t.status === 'Under Investigation'
  const options = [...TRANSITIONS[t.status]].sort((a, b) => Number(b === 'Delivered') - Number(a === 'Delivered'))
  const [to, setTo] = useState<TripStatus>(options[0]); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [f, setF] = useState({ loaded: t.loadedQty ? String(t.loadedQty) : '', delivered: '', at: toInput(Date.now()), why: '' })
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setErr(''); setF({ ...f, [k]: e.target.value }) }; const num = (s: string) => (s === '' ? NaN : Number(s))
  const late = to === 'Delivered' && !probe && f.at && new Date(fromInput(f.at)).getTime() > new Date(t.expectedArrival).getTime()
  const save = async () => {
    setBusy(true); setErr('')
    try {
      if (to === 'Cancelled') await cancelTrip(t.id, f.why)
      else if (to === 'Dispatched') await dispatchTrip(t.id, num(f.loaded))
      else if (to === 'Delivered') await (probe ? closeInvestigation(t.id, f.why) : recordDelivery(t.id, { loadedQty: num(f.loaded), deliveredQty: num(f.delivered), deliveredAt: fromInput(f.at), delayReason: f.why }))
      else await moveTrip(t.id, to as 'In Transit' | 'Delayed', f.why)
      toast('ok', `${t.tripNo}: ${to.toLowerCase()}`); onClose()
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  return <Modal open onClose={onClose} dirty={!!(f.delivered || f.why)} title={`Update ${t.tripNo}`} footer={<><Button variant="outline" onClick={onClose}>Close</Button><Button variant={to === 'Cancelled' ? 'danger' : 'primary'} loading={busy} onClick={save}>{to === 'Cancelled' ? 'Cancel trip' : probe ? 'Close investigation' : to === 'Delivered' ? 'Record delivery' : 'Save status'}</Button></>}>
    <p className="mb-3 text-mute">{v?.fleetId}, {t.product} to {t.destCity}. Now {t.status.toLowerCase()}, expected {fmtDateTime(t.expectedArrival)}.</p>
    {!probe && <FormRow label="New status"><Select value={to} onChange={e => { setTo(e.target.value as TripStatus); setErr('') }}>{options.map(o => <option key={o} value={o}>{LABEL[o]}</option>)}</Select></FormRow>}
    {(to === 'Dispatched' || (to === 'Delivered' && !probe && !t.loadedQty)) && <FormRow label={`Quantity loaded (${unit}) *`}><Input type="number" min="1" value={f.loaded} onChange={set('loaded')} placeholder={`Planned ${fmtNum(t.plannedQty)}`} /></FormRow>}
    {to === 'Delivered' && !probe && <>{t.loadedQty && <p className="mb-3">Loaded at the depot: <b>{fmtNum(t.loadedQty)} {unit}</b></p>}
      <FormRow label={`Quantity delivered (${unit}) *`}><Input type="number" min="0" value={f.delivered} onChange={set('delivered')} /></FormRow><FormRow label="Delivered at (Lagos time) *"><Input type="datetime-local" value={f.at} onChange={set('at')} /></FormRow></>}
    {(to === 'Cancelled' || to === 'Delayed' || probe || (late && !t.delayReason)) && <FormRow label={probe ? 'Outcome of the investigation *' : to === 'Cancelled' ? 'Reason for cancelling *' : 'Reason for the delay *'}><Input value={f.why} onChange={set('why')} /></FormRow>}
    {err && <p role="alert" className="text-bad font-semibold">{err}</p>}
  </Modal>
}
