import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { request, setSignedOut } from '@/data/api'
import { ROLES, mayView, mayWrite } from '@/domain/roles'
import type { AppUser, RoleKey } from '@/domain/types'
export { ROLES }

interface Auth {
  state: 'loading' | 'offline' | 'setup' | 'out' | 'in'; user: AppUser | null; role: RoleKey | null; userId: string; /** Name written to the audit log. */ actor: string; /** Shown on the sign-in page after a session ends. */ notice: string; /** The public demo: `shared` runs on a server, where accounts and settings cannot be changed. `own` is the visitor's private copy. */ demo: false | 'shared' | 'own'
  /** Signs in, sets up or uses a password link. The server answers with a cookie that scripts cannot read. */ enter: (path: 'sign-in' | 'setup' | 'link/use' | 'try', body: Record<string, string>) => Promise<void>
  logout: () => Promise<void>; retry: () => void; canView: (m: string) => boolean; canWrite: (m: string) => boolean; sensitive: boolean
}
const Ctx = createContext<Auth | null>(null)
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Auth['state']>('loading'); const [user, setUser] = useState<AppUser | null>(null); const [notice, setNotice] = useState(''); const [demo, setDemo] = useState<Auth['demo']>(false)
  const load = useCallback(() => { setState('loading'); request<{ user: AppUser | null; setup: boolean; demo: Auth['demo'] }>('me').then(x => { setDemo(x.demo); setUser(x.user); setState(x.user ? 'in' : x.setup ? 'setup' : 'out') }, () => setState('offline')) }, [])
  useEffect(() => { setSignedOut(() => { setUser(null); setState('out'); setNotice('You have been signed out. Sign in again to continue.') }); load() }, [load])
  const role = user?.role ?? null
  const v: Auth = {
    state, user, role, userId: user?.id ?? '', actor: user?.name ?? '', notice, demo, retry: load,
    enter: async (path, body) => { const x = await request<{ user: AppUser }>(path, body); setNotice(''); setUser(x.user); setState('in') },
    logout: async () => { await request('sign-out', {}); setUser(null); setNotice(''); setState('out') },
    canView: m => !!role && mayView(role, m), canWrite: m => !!role && mayWrite(role, m) && !(demo === 'shared' && ['users', 'settings'].includes(m)), sensitive: !!role && ROLES[role].sensitive,
  }
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>
}
export function useAuth() { const c = useContext(Ctx); if (!c) throw new Error('AuthProvider missing'); return c }
