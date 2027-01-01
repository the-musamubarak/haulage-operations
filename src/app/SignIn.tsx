import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useAuth } from './auth'
import { Button, FormRow, Input } from '@/components/ui'
import { Logo, LogoMark } from '@/components/Logo'
import { ApiError, request } from '@/data/api'
import { DEMO_ROLES } from '@/domain/demo'
import { MIN_PASSWORD, passwordProblem } from '@/domain/password'

function Frame({ title, intro, children }: { title: string; intro?: ReactNode; children?: ReactNode }) {
  return <div className="min-h-full grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] grid-rows-[auto_1fr] lg:grid-rows-1">
    <div className="bg-tank relative overflow-hidden flex flex-col justify-between gap-6 px-6 py-6 lg:p-12"><Logo size={36} />
      <div className="hidden lg:block absolute -left-24 top-1/2 -translate-y-1/2 opacity-95 pointer-events-none"><LogoMark size={560} /></div>
      <p className="relative text-[15px] max-w-[34ch] hidden lg:block">See every vehicle, load and loss, and what needs a decision today.</p></div>
    <main className="bg-panel flex items-start lg:items-center px-6 py-10 lg:px-16"><div className="w-full max-w-sm"><h1 className="text-[30px] font-bold leading-tight">{title}</h1>{intro && <div className="mt-2 text-mute">{intro}</div>}{children}</div></main></div>
}
/** Runs a form, shows what went wrong beside the field it belongs to, and stops a double submit. */
function useForm(run: () => Promise<unknown>, check?: () => Record<string, string>) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [fields, setFields] = useState<Record<string, string>>({})
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return; const bad = check?.() ?? {}; setFields(bad); setError(''); if (Object.values(bad).some(Boolean)) return; setBusy(true)
    try { await run() } catch (x) { const f = (x as ApiError).fields; setFields(f ?? {}); setError(f ? '' : (x as Error).message) } finally { setBusy(false) }
  }
  return { busy, error, fields, submit }
}
const Problem = ({ children }: { children: string }) => (children ? <p role="alert" className="mb-3 text-bad font-semibold">{children}</p> : null)
export function Password({ value, onChange, auto, label }: { value: string; onChange: (v: string) => void; auto: 'current-password' | 'new-password'; label: string }) {
  const [show, setShow] = useState(false)
  return <div className="relative"><Input aria-label={label} type={show ? 'text' : 'password'} autoComplete={auto} className="pr-16" value={value} onChange={e => onChange(e.target.value)} /><button type="button" className="absolute right-0 top-0 h-full px-3 text-[13px] text-brand-600 font-medium" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button></div>
}
const HINT = `At least ${MIN_PASSWORD} characters. A few unrelated words work well.`
const newPassword = (pw: string, again: string, who: { name: string; email: string }) => ({ password: passwordProblem(pw, who), again: pw === again ? '' : 'The two passwords are not the same' })

export function SignIn() {
  const { enter, notice } = useAuth(); const [email, setEmail] = useState(''); const [pw, setPw] = useState('')
  const f = useForm(() => enter('sign-in', { email, password: pw }).catch(e => { setPw(''); throw e }), () => ({ email: email.trim() ? '' : 'Enter your email', password: pw ? '' : 'Enter your password' }))
  return <Frame title="Sign in" intro={notice}>
    <form onSubmit={f.submit} noValidate className="mt-6"><FormRow label="Email" error={f.fields.email}><Input aria-label="Email" type="email" autoComplete="username" autoFocus value={email} onChange={e => setEmail(e.target.value)} /></FormRow>
      <FormRow label="Password" error={f.fields.password}><Password label="Password" auto="current-password" value={pw} onChange={setPw} /></FormRow><Problem>{f.error}</Problem><Button type="submit" variant="primary" className="w-full justify-center" loading={f.busy}>Sign in</Button></form>
    <p className="mt-6 text-[13px] text-mute">Forgotten your password, or new here? Ask an administrator for a password link.</p></Frame>
}
/** The demo's first page. Each choice signs the visitor in with no password. */
export function TryDemo() {
  const { enter, notice, demo } = useAuth(); const [busy, setBusy] = useState(''); const [error, setError] = useState('')
  const go = async (role: string) => { if (busy) return; setBusy(role); setError(''); try { await enter('try', { role }) } catch (e) { setError((e as Error).message); setBusy('') } }
  return <Frame title="Try the demo" intro={notice || 'No password needed. Pick a job and look around.'}>
    <div className="mt-6 space-y-3">{DEMO_ROLES.map((r, i) => <button key={r.role} disabled={!!busy} onClick={() => go(r.role)} className={'block w-full text-left rounded border-[1.5px] border-ink px-4 py-3 disabled:opacity-60 ' + (i ? 'hover:bg-brand-50' : 'bg-plate hover:brightness-95')}><b className="block font-semibold">{busy === r.role ? 'Opening…' : r.label}</b><span className="block text-[13px] mt-0.5">{r.about}</span></button>)}</div>
    <div className="mt-3"><Problem>{error}</Problem></div>
    <p className="mt-4 text-[13px] text-mute">Every vehicle, trip and person here is made up. {demo === 'own' ? 'You get your own copy, so change anything you like. Nobody else sees it, and it starts fresh when you reload the page.' : 'Other visitors can see what you enter, so leave out real names and details. Everything starts fresh at 3 am, Lagos time.'}</p></Frame>
}
export function Setup() {
  const { enter } = useAuth(); const [x, setX] = useState({ code: '', name: '', email: '', password: '', again: '' }); const set = (k: keyof typeof x) => (e: { target: { value: string } }) => setX({ ...x, [k]: e.target.value })
  const f = useForm(() => enter('setup', { code: x.code, name: x.name, email: x.email, password: x.password }), () => ({ code: x.code.trim() ? '' : 'Enter the setup code', name: x.name.trim() ? '' : 'Enter your full name', email: /^\S+@\S+\.\S+$/.test(x.email.trim()) ? '' : 'Enter a full email address', ...newPassword(x.password, x.again, x) }))
  return <Frame title="Create the first administrator" intro="This happens once. The setup code is in the server's log, so only someone who runs the server can do it.">
    <form onSubmit={f.submit} noValidate className="mt-6"><FormRow label="Setup code" error={f.fields.code}><Input aria-label="Setup code" autoComplete="off" autoFocus value={x.code} onChange={set('code')} placeholder="xxxx-xxxx-xxxx" /></FormRow>
      <FormRow label="Full name" error={f.fields.name}><Input aria-label="Full name" autoComplete="name" value={x.name} onChange={set('name')} /></FormRow><FormRow label="Email" error={f.fields.email}><Input aria-label="Email" type="email" autoComplete="username" value={x.email} onChange={set('email')} /></FormRow>
      <FormRow label="Password" error={f.fields.password}><Password label="Password" auto="new-password" value={x.password} onChange={v => setX({ ...x, password: v })} /></FormRow><p className="-mt-2 mb-3 text-[13px] text-mute">{HINT}</p>
      <FormRow label="Password again" error={f.fields.again}><Password label="Password again" auto="new-password" value={x.again} onChange={v => setX({ ...x, again: v })} /></FormRow><Problem>{f.error}</Problem><Button type="submit" variant="primary" className="w-full justify-center" loading={f.busy}>Create administrator</Button></form></Frame>
}
export function ChoosePassword({ token, done }: { token: string; done: () => void }) {
  const { enter } = useAuth(); const [who, setWho] = useState<{ name: string; email: string } | null>(null); const [bad, setBad] = useState(''); const [pw, setPw] = useState(''); const [again, setAgain] = useState('')
  useEffect(() => { request<{ name: string; email: string }>('link', { token }).then(setWho, e => setBad(e.message)) }, [token])
  const f = useForm(() => enter('link/use', { token, password: pw }).then(done), () => newPassword(pw, again, who!))
  if (bad) return <Frame title="This link does not work" intro={bad}><Button className="mt-6" variant="outline" onClick={done}>Go to sign in</Button></Frame>
  if (!who) return <Frame title="Checking your link" />
  return <Frame title="Choose your password" intro={<>For <b className="text-ink">{who.name}</b>. You will sign in with {who.email}.</>}>
    <form onSubmit={f.submit} noValidate className="mt-6"><input type="text" hidden readOnly autoComplete="username" value={who.email} /><FormRow label="New password" error={f.fields.password}><Password label="New password" auto="new-password" value={pw} onChange={setPw} /></FormRow><p className="-mt-2 mb-3 text-[13px] text-mute">{HINT}</p>
      <FormRow label="New password again" error={f.fields.again}><Password label="New password again" auto="new-password" value={again} onChange={setAgain} /></FormRow><Problem>{f.error}</Problem><Button type="submit" variant="primary" className="w-full justify-center" loading={f.busy}>Save password and sign in</Button></form></Frame>
}
export function Offline() { const { retry } = useAuth(); return <Frame title="Cannot reach the server" intro="Check your connection. If others have the same problem, the server may be down."><Button className="mt-6" variant="primary" onClick={retry}>Try again</Button></Frame> }
/** The form on the account page. */
export function ChangePassword({ onDone }: { onDone: () => void }) {
  const { user } = useAuth(); const empty = { old: '', password: '', again: '' }; const [x, setX] = useState(empty); const set = (k: keyof typeof x) => (v: string) => setX({ ...x, [k]: v })
  const f = useForm(async () => { await request('password', { old: x.old, password: x.password }); setX(empty); onDone() }, () => ({ old: x.old ? '' : 'Enter your current password', ...newPassword(x.password, x.again, user!) }))
  return <form onSubmit={f.submit} noValidate><input type="text" hidden readOnly autoComplete="username" value={user!.email} /><FormRow label="Current password" error={f.fields.old}><Password label="Current password" auto="current-password" value={x.old} onChange={set('old')} /></FormRow>
    <FormRow label="New password" error={f.fields.password}><Password label="New password" auto="new-password" value={x.password} onChange={set('password')} /></FormRow><p className="-mt-2 mb-3 text-[13px] text-mute">{HINT}</p><FormRow label="New password again" error={f.fields.again}><Password label="New password again" auto="new-password" value={x.again} onChange={set('again')} /></FormRow>
    <Problem>{f.error}</Problem><Button type="submit" variant="primary" loading={f.busy}>Change password</Button></form>
}
