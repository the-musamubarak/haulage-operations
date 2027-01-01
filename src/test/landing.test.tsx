import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Gate } from '@/app/App'
import { AuthProvider } from '@/app/auth'
import { ToastProvider } from '@/components/ui'
import { COMPANY } from '@/config/brand.tokens'
import { DEMO_ROLES } from '@/domain/demo'

const calls: [string, string | undefined][] = []; let demo: false | 'own' | 'shared'
beforeEach(() => {
  calls.length = 0; HTMLCanvasElement.prototype.getContext = (() => null) as never; HTMLMediaElement.prototype.pause = () => {}
  vi.stubGlobal('matchMedia', () => ({ matches: true })); vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} }); vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('fetch', async (u: string, o?: RequestInit) => { calls.push([u, o?.body as string]); return u.endsWith('/me') ? { ok: true, status: 200, json: async () => ({ user: null, setup: false, demo }) } : { ok: false, status: 400, json: async () => ({ error: 'The demo is resting.' }) } })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const show = () => render(<ToastProvider><AuthProvider><Gate /></AuthProvider></ToastProvider>)
const credit = () => screen.getAllByRole('link', { name: new RegExp(COMPANY.name) }).every(a => a.getAttribute('href') === COMPANY.url)

it('the demo opens with the landing page, and each role on the sign goes straight in', async () => {
  demo = 'own'; show(); await screen.findByRole('heading', { level: 1, name: /every.litre went/ }); expect(credit()).toBe(true); expect(screen.getByText(/own private copy/)).toBeTruthy()
  for (const r of DEMO_ROLES) { fireEvent.click(screen.getByRole('button', { name: new RegExp(r.name) })); await waitFor(() => expect(calls.at(-1)).toEqual(['/api/try', JSON.stringify({ role: r.role })])); await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('The demo is resting.')) }
})
it('the shared demo warns that others can see what is entered', async () => { demo = 'shared'; show(); expect(await screen.findByText(/Other visitors can see what you enter/)).toBeTruthy() })
it('the real app goes straight to sign in, with the company credit', async () => { demo = false; show(); await screen.findByRole('heading', { name: 'Sign in' }); expect(credit()).toBe(true); expect(screen.queryByText(/Which way in/)).toBeNull() })
