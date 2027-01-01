import { Link } from 'react-router-dom'
import type { Vehicle, VehicleStatus } from '@/domain/types'

const PARTS: { s: VehicleStatus; name: string; fill: string; text: string }[] = [
  { s: 'On Trip', name: 'On trip', fill: '#00664A', text: '#fff' }, { s: 'Available', name: 'Available', fill: '#7FBFA6', text: '#1C2321' }, { s: 'Under Maintenance', name: 'Under maintenance', fill: '#E3B04B', text: '#1C2321' },
  { s: 'Inactive', name: 'Inactive', fill: '#A3AFAA', text: '#1C2321' }, { s: 'Suspended', name: 'Suspended', fill: '#D98A82', text: '#1C2321' }, { s: 'Out of Service', name: 'Out of service', fill: '#B3261E', text: '#fff' },
]
/** The whole fleet as one tanker. Each compartment is a vehicle status, sized by how many vehicles are in it. */
export function FleetTank({ vehicles }: { vehicles: Vehicle[] }) {
  const parts = PARTS.map(p => ({ ...p, n: vehicles.filter(v => v.status === p.s).length })).filter(p => p.n > 0); const total = vehicles.length
  if (!total) return <p className="text-mute">No vehicles at this depot.</p>
  const wheel = (k: number) => <span key={k} className="h-8 w-8 rounded-full border-[7px] border-ink bg-tank" />
  return <div>
    <div className="flex items-end gap-2" aria-hidden="true">
      <div className="flex-1 min-w-0">
        <div className="flex gap-[3px] px-7">{parts.map(p => <span key={p.s} style={{ flexGrow: p.n, flexBasis: 0 }} className="flex justify-center min-w-0"><span className="h-2 w-9 max-w-[70%] rounded-t bg-ink/75" /></span>)}</div>
        <div className="flex gap-[3px] h-[84px] rounded-[42px/50%] overflow-hidden bg-panel">{parts.map(p => <span key={p.s} style={{ flexGrow: p.n, flexBasis: 0, background: p.fill, color: p.text }} className="relative flex items-center justify-center min-w-0">
          <span className="absolute inset-x-0 top-0 h-[26%] bg-white/15" />{p.n / total >= 0.05 && <span className="relative text-[22px] font-bold">{p.n}</span>}</span>)}</div>
        <div className="h-2 bg-ink mx-5" /><div className="flex justify-between px-10 -mt-1"><span className="flex gap-1">{[1, 2, 3].map(wheel)}</span><span className="hidden sm:flex gap-1">{[4, 5].map(wheel)}</span></div>
      </div>
      <svg className="hidden sm:block shrink-0" width="92" height="118" viewBox="0 0 92 118"><path d="M4 100V22C4 14 10 8 18 8H56C62 8 66 11 69 17L82 46C84 50 86 54 86 60V100Z" fill="#1C2321" /><path d="M40 20H55C58 20 60 21 61 24L72 48H40Z" fill="#DBE2DF" /><rect x="62" y="68" width="22" height="13" rx="1.5" fill="#F07D1A" /><circle cx="56" cy="102" r="12.5" fill="#DBE2DF" stroke="#1C2321" strokeWidth="7" /></svg>
    </div>
    <ul className="mt-4 flex flex-wrap gap-x-7 gap-y-2">{parts.map(p => <li key={p.s}><Link to={`/fleet?Status=${encodeURIComponent(p.s)}`} className="group flex items-baseline gap-2"><span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: p.fill }} /><span className="font-bold text-[17px]">{p.n}</span><span className="text-mute group-hover:text-ink group-hover:underline">{p.name}</span></Link></li>)}</ul>
  </div>
}
