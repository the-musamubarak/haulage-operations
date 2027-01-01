import { expect, it, vi } from 'vitest'
vi.mock('../../server/store', () => import('@/demo/store')); vi.mock('../../server/auth', () => import('@/demo/auth'))
import { handle } from '@/demo/backend'
import { DEFAULT_SETTINGS } from '@/config/settings'

const as = async (role: string) => { const { user } = await handle('try', { role }); return user }
const data = async () => (await handle('data?epoch=&since=0')).rows
it('needs a role first, and offers only the demo roles', async () => {
  expect(await handle('me')).toEqual({ user: null, setup: false, demo: 'own' }); await expect(handle('data')).rejects.toMatchObject({ status: 401 })
  await expect(handle('try', { role: 'hr' })).rejects.toThrow(/not available/); expect((await as('superadmin')).role).toBe('superadmin')
})
it('keeps the real rules: nobody approves their own request, and each role sees its own part', async () => {
  const me = await as('dispatch'); const rows = await data(); expect(rows.audit).toEqual([]); expect(rows.drivers[0].phone).toMatch(/•/)
  const mine = rows.trips.find((t: any) => t.status === 'Awaiting Approval' && t.preparedBy.includes(me.id)); await expect(handle('do/approveTrip', { id: mine.id })).rejects.toThrow(/approve/i)
  await expect(handle('do/settings', { settings: DEFAULT_SETTINGS })).rejects.toMatchObject({ status: 403 })
})
it('saves changes, tells the page only what is new, and undoes a command that fails', async () => {
  await as('superadmin'); const first = await handle('data?epoch=&since=0'); await handle('do/settings', { settings: { ...DEFAULT_SETTINGS, licenceWarnDays: 45 } })
  const next = await handle(`data?epoch=${first.epoch}&since=${first.rev}`); expect(next.all).toBe(false); expect(next.rows.meta[0].value.licenceWarnDays).toBe(45); expect(next.rows.audit).toHaveLength(1)
  await expect(handle('do/approveTrip', { id: 'none' })).rejects.toThrow(); expect((await handle(`data?epoch=${next.epoch}&since=${next.rev}`)).rev).toBe(next.rev)
})
it('answers requests that arrive together one at a time', async () => {
  await as('superadmin'); const r = await Promise.allSettled([...Array(5)].map((_, i) => handle('do/settings', { settings: { ...DEFAULT_SETTINGS, licenceWarnDays: 50 + i } }))); expect(r.every(x => x.status === 'fulfilled')).toBe(true); expect((await data()).meta[0].value.licenceWarnDays).toBe(54)
})
it('has no passwords, and signing out closes the door', async () => {
  await expect(handle('do/passwordLink', { id: 'usr-2' })).rejects.toThrow(/no passwords/); for (const p of ['sign-in', 'setup', 'link', 'password']) await expect(handle(p, {})).rejects.toMatchObject({ status: 403 })
  await handle('sign-out', {}); await expect(handle('data')).rejects.toMatchObject({ status: 401 })
})
