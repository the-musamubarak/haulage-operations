import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Gate } from '@/app/App'
import { AuthProvider } from '@/app/auth'
import { ToastProvider } from '@/components/ui'
import { PRESETS } from '@/config/presets'
import { createLink, setupCodeForTests } from '../../server/auth'
import { db } from '../../server/db'
import { createRecord, deleteRecord, blockers } from '../../server/repo'
import { seedIfEmpty } from '../../server/seed'
import { startServer } from './server'

const ROUTES = ['/', '/operations', '/fleet', '/trips', '/dispatch', '/depots', '/deliveries', '/loss', '/theft', '/risks', '/incidents', '/hsse', '/actions', '/compliance', '/drivers', '/faults', '/maintenance', '/assets', '/reports', '/kpis', '/submissions', '/notifications', '/account', '/admin/users', '/admin/audit', '/admin/settings']
let s: Awaited<ReturnType<typeof startServer>>; let b: ReturnType<(typeof s)['browser']>; const real = globalThis.fetch
beforeAll(async () => {
  await seedIfEmpty(PRESETS[0]); s = await startServer(); b = s.browser()
  globalThis.fetch = (async (u: string, o?: RequestInit) => { if (!u.startsWith('/api/')) return real(u, o); const r = await b.call(u.slice(5), o?.body as string | undefined); return { ok: r.status < 400, status: r.status, json: async () => r.body } }) as typeof fetch
})
afterAll(async () => { globalThis.fetch = real; await s.close() })
const show = () => render(<ToastProvider><AuthProvider><Gate /></AuthProvider></ToastProvider>)
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
async function mount(route: string) { window.location.hash = '#' + route; const r = show(); await waitFor(() => expect(r.container.querySelector('aside')).not.toBeNull(), { timeout: 55000 }); return r }

describe('app', () => {
  it('sets up the first administrator, signs out and signs in again', async () => {
    show(); await screen.findByText('Create the first administrator'); type('Setup code', setupCodeForTests()); type('Full name', 'Halima Test'); type('Email', 'halima@example.com'); type('Password', 'orange kettle 48 river'); type('Password again', 'different'); fireEvent.click(screen.getByRole('button', { name: 'Create administrator' }))
    expect(await screen.findByText('The two passwords are not the same')).toBeTruthy(); type('Password again', 'orange kettle 48 river'); fireEvent.click(screen.getByRole('button', { name: 'Create administrator' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }, { timeout: 20000 })); await screen.findByRole('heading', { name: 'Sign in' })
    type('Email', 'halima@example.com'); type('Password', 'wrong'); fireEvent.click(screen.getByRole('button', { name: 'Sign in' })); expect(await screen.findByText(/do not match/)).toBeTruthy()
    type('Password', 'orange kettle 48 river'); fireEvent.click(screen.getByRole('button', { name: 'Sign in' })); await screen.findByRole('button', { name: 'Sign out' }, { timeout: 20000 }); cleanup()
  })
  it('renders every route without crashing', async () => {
    for (const route of ROUTES) { const r = await mount(route); await waitFor(() => expect(r.container.querySelector('h1'), route).not.toBeNull(), { timeout: 20000 }); expect(r.container.textContent).not.toMatch(/Something went wrong|Access restricted/); cleanup() }
  })
  it('a password link signs the person in with only their own role', async () => {
    await b.call('sign-out', {}); window.location.hash = '#/password/' + (await createLink('usr-13', 'test')).token; show(); await screen.findByText('Choose your password'); type('New password', 'seven quiet lanterns 9'); type('New password again', 'seven quiet lanterns 9'); fireEvent.click(screen.getByRole('button', { name: /Save password/ }))
    await screen.findByRole('button', { name: 'Sign out' }, { timeout: 20000 }); expect(window.location.hash).toBe('#/'); cleanup(); const r = await mount('/admin/settings'); expect(r.container.textContent).toMatch(/Access restricted/); cleanup()
  })
  it('CRUD and relation checks', async () => {
    const v = (await db.vehicles.toArray())[0]; expect((await blockers('vehicles', v.id)).length).toBeGreaterThan(0); await expect(deleteRecord('vehicles', v.id, 'test')).rejects.toThrow(/Cannot delete/)
    const row = await createRecord('faults', { vehicleId: v.id, system: 'Engine', description: 't', severity: 'Minor', status: 'Reported' }, 'test'); expect(row.faultNo).toMatch(/^FLT-\d{5}$/); await deleteRecord('faults', row.id, 'test'); expect(await db.faults.get(row.id)).toBeUndefined()
  })
})
