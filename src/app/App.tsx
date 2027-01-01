import { HashRouter, Route, Routes, Navigate } from 'react-router-dom'
import { Suspense, lazy, useEffect, useState } from 'react'
import { Shell, RequireModule } from './Shell'
import { ChoosePassword, Offline, Setup, SignIn } from './SignIn'
import { useAuth } from './auth'
import { DataProvider } from '@/data/DataContext'
import Dashboard from '@/features/Dashboard'
import Loss from '@/features/Loss'
import Reports from '@/features/Reports'
import { AccountPage, NotificationsPage, SettingsPage, PlannedPage } from '@/features/Misc'
import * as M from '@/features/modules'
import type { ReactNode } from 'react'

/** The map is large, so it is only loaded when someone opens it. */
const OpsMap = lazy(() => import('@/features/OpsMap'))
/** Only the demo opens with this page. The real app goes straight to sign in. */
const Landing = lazy(() => import('@/landing/Landing'))
const R = (mod: string, el: ReactNode) => <RequireModule mod={mod}>{el}</RequireModule>
const linkToken = () => /^#\/password\/([\w-]{20,})$/.exec(location.hash)?.[1] ?? ''
/** Nothing is loaded from the server until someone has signed in. */
export function Gate() {
  const { state, userId, demo } = useAuth(); const [token, setToken] = useState(linkToken)
  useEffect(() => { const f = () => setToken(linkToken()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f) }, [])
  // Leaves no used link in the address bar or the history.
  if (token && !demo) return <ChoosePassword key={token} token={token} done={() => { history.replaceState(null, '', '#/'); setToken('') }} />
  if (state === 'loading') return null
  if (state === 'offline') return <Offline />
  if (state === 'setup') return <Setup />
  if (state === 'out') return demo ? <Suspense fallback={<div className="min-h-full bg-brand-700" />}><Landing /></Suspense> : <SignIn />
  return <DataProvider key={userId}><App /></DataProvider>
}
export default function App() {
  return <HashRouter><Routes>
    <Route element={<Shell />}>
      <Route index element={R('dashboard', <Dashboard />)} /><Route path="operations" element={R('operations', <Suspense fallback={<div className="skeleton h-[60vh]" />}><OpsMap /></Suspense>)} />
      <Route path="fleet" element={R('fleet', <M.FleetPage />)} /><Route path="trips" element={R('trips', <M.TripsPage />)} /><Route path="dispatch" element={R('dispatch', <M.TripsPage dispatchQueue />)} />
      <Route path="depots" element={R('depots', <M.DepotsPage />)} /><Route path="deliveries" element={R('deliveries', <M.DeliveriesPage />)} />
      <Route path="loss" element={R('loss', <Loss />)} /><Route path="theft" element={R('theft', <M.TheftPage />)} /><Route path="risks" element={R('risks', <M.RisksPage />)} /><Route path="incidents" element={R('incidents', <M.IncidentsPage />)} />
      <Route path="hsse" element={R('hsse', <PlannedPage id="hsse" />)} /><Route path="actions" element={R('actions', <M.ActionsPage />)} /><Route path="compliance" element={R('compliance', <M.CompliancePage />)} />
      <Route path="drivers" element={R('drivers', <M.DriversPage />)} /><Route path="faults" element={R('faults', <M.FaultsPage />)} /><Route path="maintenance" element={R('maintenance', <M.MaintenancePage />)} /><Route path="assets" element={R('assets', <PlannedPage id="assets" />)} />
      <Route path="reports" element={R('reports', <Reports />)} /><Route path="kpis" element={R('kpis', <PlannedPage id="kpis" />)} /><Route path="submissions" element={R('submissions', <PlannedPage id="submissions" />)} />
      <Route path="account" element={<AccountPage />} /><Route path="notifications" element={R('notifications', <NotificationsPage />)} /><Route path="admin/users" element={R('users', <M.UsersPage />)} /><Route path="admin/audit" element={R('audit', <M.AuditPage />)} /><Route path="admin/settings" element={R('settings', <SettingsPage />)} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Route></Routes></HashRouter>
}
