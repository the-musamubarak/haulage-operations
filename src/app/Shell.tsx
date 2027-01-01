import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom'
import { Bell, ChevronDown, LayoutDashboard, Map, Truck, Route, Send, Warehouse, ClipboardCheck, ShieldAlert, AlertOctagon, HardHat, ListChecks, FileCheck2, Users, Wrench, Boxes, BarChart3, Gauge, Database, Settings, UserCog, ScrollText, Menu, Fuel, Cog, LogOut, Crosshair } from 'lucide-react'
import { useAuth, ROLES } from './auth'
import { useData } from '@/data/DataContext'
import { useAlerts } from '@/features/Misc'
import { BRAND, COMPANY } from '@/config/brand.tokens'
import { Logo, LogoMark } from '@/components/Logo'
import { Button, Card, useToast } from '@/components/ui'

const NAV: { group: string; items: { to: string; label: string; icon: ReactNode; mod: string; soon?: boolean }[] }[] = [
  { group: 'Overview', items: [{ to: '/', label: 'Executive dashboard', icon: <LayoutDashboard />, mod: 'dashboard' }, { to: '/operations', label: 'Operations map', icon: <Map />, mod: 'operations' }] },
  { group: 'Operations', items: [{ to: '/fleet', label: 'Fleet management', icon: <Truck />, mod: 'fleet' }, { to: '/trips', label: 'Trip monitoring', icon: <Route />, mod: 'trips' }, { to: '/dispatch', label: 'Dispatch management', icon: <Send />, mod: 'dispatch' }, { to: '/depots', label: 'Depot operations', icon: <Warehouse />, mod: 'depots' }, { to: '/deliveries', label: 'Delivery & reconciliation', icon: <ClipboardCheck />, mod: 'deliveries' }] },
  { group: 'Risk & safety', items: [{ to: '/loss', label: 'Loss & shortage intelligence', icon: <Crosshair />, mod: 'loss' }, { to: '/theft', label: 'Fuel theft reports', icon: <Fuel />, mod: 'theft' }, { to: '/risks', label: 'Risk register', icon: <ShieldAlert />, mod: 'risks' }, { to: '/incidents', label: 'Incident management', icon: <AlertOctagon />, mod: 'incidents' }, { to: '/hsse', label: 'HSSE & safety', icon: <HardHat />, mod: 'hsse', soon: true }, { to: '/actions', label: 'Corrective actions', icon: <ListChecks />, mod: 'actions' }, { to: '/compliance', label: 'Compliance', icon: <FileCheck2 />, mod: 'compliance' }] },
  { group: 'Resources', items: [{ to: '/drivers', label: 'Driver management', icon: <Users />, mod: 'drivers' }, { to: '/faults', label: 'Vehicle faults', icon: <Cog />, mod: 'faults' }, { to: '/maintenance', label: 'Maintenance', icon: <Wrench />, mod: 'maintenance' }, { to: '/assets', label: 'Asset management', icon: <Boxes />, mod: 'assets', soon: true }] },
  { group: 'Intelligence', items: [{ to: '/reports', label: 'Reports & analytics', icon: <BarChart3 />, mod: 'reports' }, { to: '/kpis', label: 'Performance indicators', icon: <Gauge />, mod: 'kpis', soon: true }, { to: '/submissions', label: 'Data quality & submissions', icon: <Database />, mod: 'submissions', soon: true }] },
  { group: 'System', items: [{ to: '/notifications', label: 'Notifications', icon: <Bell />, mod: 'notifications' }, { to: '/admin/users', label: 'User management', icon: <UserCog />, mod: 'users' }, { to: '/admin/audit', label: 'Audit logs', icon: <ScrollText />, mod: 'audit' }, { to: '/admin/settings', label: 'Settings', icon: <Settings />, mod: 'settings' }] },
]

export function Shell() {
  const { role, user, canView, logout, demo } = useAuth(); const [open, setOpen] = useState(false); const [shut, setShut] = useState<Record<string, boolean>>({}); const [bell, setBell] = useState(false)
  const d = useData(); const sample = d.vehicles.some(v => v.isSample); const toast = useToast(); const leave = () => logout().catch(e => toast('err', `You are still signed in. ${e.message}`)); const { unread, markRead } = useAlerts(); const loc = useLocation()
  const tray = useRef<HTMLDivElement>(null)
  useEffect(() => { setBell(false); setOpen(false) }, [loc.pathname])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setBell(false); setOpen(false) } }; const away = (e: PointerEvent) => { if (!tray.current?.contains(e.target as Node)) setBell(false) }
    window.addEventListener('keydown', key); window.addEventListener('pointerdown', away); return () => { window.removeEventListener('keydown', key); window.removeEventListener('pointerdown', away) }
  }, [])
  if (!role) return null
  const urgent = unread.filter(a => a.severity === 'Critical' || a.severity === 'High')
  const nav = <nav className="py-3" aria-label="Main">{NAV.map(g => { const items = g.items.filter(i => canView(i.mod)); if (!items.length) return null
    return <div key={g.group} className="mb-1"><button className="w-full flex items-center justify-between px-4 py-1.5 text-[13px] text-mute hover:text-ink" onClick={() => setShut({ ...shut, [g.group]: !shut[g.group] })} aria-expanded={!shut[g.group]}>{g.group}<ChevronDown className={'h-3.5 w-3.5 transition-transform ' + (shut[g.group] ? '-rotate-90' : '')} /></button>
      {!shut[g.group] && items.map(i => <NavLink key={i.to} to={i.to} end={i.to === '/'} onClick={() => setOpen(false)} className={({ isActive }) => 'flex items-center gap-2.5 mx-2 px-2.5 py-1.5 rounded border-[1.5px] text-[14px] [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0 ' + (isActive ? 'bg-plate border-ink font-semibold' : 'border-transparent hover:bg-panel/70')}>{i.icon}<span>{i.label}</span>{i.soon && <span className="ml-auto text-[12px] text-mute">Planned</span>}</NavLink>)}</div> })}</nav>
  return <div className="min-h-full flex">
    <aside className={'fixed lg:sticky top-0 z-40 h-screen w-64 shrink-0 bg-tank border-r border-line overflow-y-auto transition-[transform,visibility] no-print ' + (open ? 'translate-x-0' : 'invisible -translate-x-full lg:visible lg:translate-x-0')}>
      <Link to="/" className="block px-4 pt-5 pb-2"><Logo size={34} sub="Operations Intelligence" /></Link>{nav}
      <p className="sticky bottom-0 bg-tank px-4 py-3 border-t border-line text-[13px] text-mute">Built by <a className="font-semibold text-ink underline underline-offset-2" href={COMPANY.url} target="_blank" rel="noopener">{COMPANY.name}</a></p></aside>
    {open && <div className="fixed inset-0 z-30 bg-ink/40 lg:hidden" onClick={() => setOpen(false)} />}
    <div className="flex-1 min-w-0 flex flex-col">
      {demo ? <div className="bg-ink text-white text-[13px] px-4 py-1.5 no-print flex flex-wrap items-center gap-x-4"><span>Demo with made-up data. {demo === 'own' ? 'This copy is yours alone. Reloading the page starts it fresh.' : 'Other visitors can see what you enter, so leave out real details.'}</span><button className="underline underline-offset-2 font-semibold" onClick={leave}>Switch role</button></div> : sample && <div className="bg-ink text-white text-[13px] px-4 py-1.5 no-print">Sample data. The vehicles, trips and people shown here are made up.</div>}
      <header className="sticky top-0 z-20 bg-panel border-b border-line px-4 h-12 flex items-center gap-3 no-print">
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Menu className="h-5 w-5" /></Button>
        <Link to="/" className="lg:hidden" aria-label={`${BRAND.short} dashboard`}><LogoMark size={26} /></Link>
        <div ref={tray} className="ml-auto flex items-center gap-2 relative">
          <Button variant="ghost" size="icon" aria-label={`Notifications, ${urgent.length} urgent unread`} aria-expanded={bell} className="relative mr-4" onClick={() => setBell(!bell)}><Bell className="h-4 w-4" />{urgent.length > 0 && <span className="absolute -top-0.5 left-[18px] bg-bad text-white text-[11px] font-semibold rounded-full min-w-4 h-4 px-1 flex items-center justify-center">{urgent.length > 99 ? '99+' : urgent.length}</span>}</Button>
          <Link to="/account" aria-label={`Your account, ${user!.name}`} className="text-[13px] leading-tight text-right rounded px-2 py-1 hover:bg-brand-50"><b className="block font-semibold max-w-[40vw] truncate">{user!.name}</b><span className="text-mute">{ROLES[role].label}</span></Link><Button variant="ghost" size="icon" aria-label="Sign out" onClick={leave}><LogOut className="h-4 w-4" /></Button>
          {bell && <Card className="absolute right-0 top-10 w-[360px] max-w-[92vw] z-50"><div className="px-4 py-2 font-semibold border-b border-line">Urgent alerts</div><ul className="max-h-80 overflow-auto divide-y divide-line">{urgent.slice(0, 8).map(a => <li key={a.id}><Link to={a.link} onClick={() => { markRead(a.id); setBell(false) }} className="block px-4 py-2 hover:bg-brand-50"><div className="text-[13px] font-medium">{a.title}</div><div className="text-[12px] text-mute">{a.severity}: {a.type.toLowerCase()}</div></Link></li>)}{!urgent.length && <li className="px-4 py-4 text-mute">No unread critical or high alerts.</li>}</ul>
            <Link to="/notifications" onClick={() => setBell(false)} className="block px-4 py-2 border-t border-line text-brand-600 font-medium">View all notifications</Link></Card>}</div>
      </header>
      <main className={loc.pathname === '/operations' ? 'w-full' : 'p-4 lg:p-6 max-w-[1500px] w-full mx-auto'} key={loc.pathname}><Outlet /></main>
    </div></div>
}

export function RequireModule({ mod, children }: { mod: string; children: ReactNode }) {
  const { canView } = useAuth()
  return canView(mod) ? <>{children}</> : <Card className="max-w-lg mx-auto mt-10"><div className="p-6"><h1 className="text-lg font-semibold">Access restricted</h1><p className="text-mute mt-1">Your role does not include this module. Ask an administrator if you need it.</p><Link to="/" className="inline-block mt-4 text-brand-600 font-medium">Back to dashboard</Link></div></Card>
}
