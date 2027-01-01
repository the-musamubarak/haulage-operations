import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { X, CheckCircle2, AlertTriangle, Info, Loader2 } from 'lucide-react'

export const cx = clsx

type BtnVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'
export function Button({ variant = 'secondary', size = 'md', loading, icon, children, className, disabled, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'icon'; loading?: boolean; icon?: ReactNode }) {
  const v: Record<BtnVariant, string> = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700 border-transparent', secondary: 'bg-brand-50 text-brand-700 hover:bg-brand-100 border-transparent',
    outline: 'bg-panel text-ink border-line hover:border-mute', ghost: 'bg-transparent text-mute hover:bg-brand-50 hover:text-ink border-transparent', danger: 'bg-bad text-white hover:opacity-90 border-transparent',
  }
  const s = { sm: 'h-8 px-2.5 text-[13px]', md: 'h-9 px-3.5', icon: 'h-8 w-8 justify-center' }[size]
  return <button {...p} disabled={disabled || loading} className={cx('inline-flex items-center gap-1.5 rounded border font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap', v[variant], s, className)}>
    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}{children}</button>
}

export function Card({ children, className }: { children: ReactNode; className?: string }) { return <section className={cx('bg-panel border border-line rounded', className)}>{children}</section> }
export function CardHeader({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return <div className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2"><div><h3 className="font-semibold text-[15px]">{title}</h3>{sub && <p className="text-[12px] text-mute mt-0.5">{sub}</p>}</div>{right}</div>
}

const TONES: Record<string, string> = {
  good: 'bg-ok/10 text-ok', warn: 'bg-warn/15 text-[#7a5000]', bad: 'bg-bad/10 text-bad', info: 'bg-info/10 text-info', neutral: 'bg-line/60 text-mute',
}
const MAP: Record<string, string> = {
  Available: 'good', 'On Trip': 'info', 'Under Maintenance': 'warn', Inactive: 'neutral', 'Out of Service': 'bad', Suspended: 'bad',
  Delivered: 'good', 'In Transit': 'info', Dispatched: 'info', Loading: 'info', Delayed: 'warn', Cancelled: 'neutral', Scheduled: 'neutral', 'Awaiting Approval': 'warn', 'Under Investigation': 'bad',
  Low: 'good', Medium: 'warn', High: 'bad', Critical: 'bad', Minor: 'neutral', Major: 'warn', 'Safety-critical': 'bad',
  Reported: 'warn', Diagnosed: 'warn', 'In repair': 'info', Fixed: 'good', Deferred: 'neutral', 'Under investigation': 'bad', Substantiated: 'bad', 'Not substantiated': 'neutral', Closed: 'neutral', Resolved: 'good',
  'Auto-cleared': 'neutral', 'Pending review': 'warn', Explained: 'info', Approved: 'good', Open: 'warn', Mitigating: 'info', Accepted: 'neutral', Completed: 'good', Overdue: 'bad', 'In progress': 'info',
  Active: 'good', 'On leave': 'warn', Terminated: 'neutral', Operational: 'good', Limited: 'warn', Verified: 'good', 'In Progress': 'info', 'Submitted for Review': 'info', Identified: 'neutral', Assigned: 'neutral',
  'Under Review': 'warn', 'Action Required': 'bad', Online: 'good', Offline: 'bad', 'Not fitted': 'neutral', Expired: 'bad', 'Due in 30 days': 'warn', 'Up to date': 'good', 'Not in use': 'neutral', Ready: 'good', 'Link created': 'info', 'No password yet': 'neutral', Disabled: 'neutral', 'Expiring soon': 'warn', Valid: 'good',
}
export function Badge({ children, tone }: { children: ReactNode; tone?: string }) {
  const t = tone ?? MAP[String(children)] ?? 'neutral'
  return <span className={cx('inline-flex items-center rounded px-1.5 py-0.5 text-[12px] font-medium whitespace-nowrap', TONES[t])}>{children}</span>
}

export function KpiCard({ label, value, sub, tone, to }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'bad' | 'warn' | 'good'; to?: string }) {
  const body = <div className={cx('px-4 py-3 h-full', to && 'hover:bg-brand-50 transition-colors')}>
    <div className="text-[13px] text-mute leading-tight">{label}</div>
    <div className={cx('text-[26px] font-bold leading-8 mt-1.5', tone === 'bad' && 'text-bad', tone === 'warn' && 'text-[#8a5a00]', tone === 'good' && 'text-ok')}>{value}</div>
    {sub && <div className="text-[12px] text-mute mt-0.5">{sub}</div>}</div>
  return <div className="border-r border-b border-line -mb-px">{to ? <Link to={to} className="block h-full">{body}</Link> : body}</div>
}
/** One instrument strip for a set of figures, divided by rules instead of split into separate cards. */
export function KpiRow({ children, className }: { children: ReactNode; className?: string }) { return <div className={cx('bg-panel border border-line rounded overflow-hidden mb-4', className)}><div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 -mr-px">{children}</div></div> }

export function PageHeader({ title, desc, actions }: { crumbs: string[]; title: string; desc?: string; actions?: ReactNode }) {
  return <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-[28px] font-bold leading-tight tracking-[-0.01em]">{title}</h1>{desc && <p className="text-mute mt-1 max-w-3xl">{desc}</p>}</div>
    <div className="flex flex-wrap gap-2 no-print">{actions}</div></header>
}

const FOCUSABLE = 'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]'
export function Modal({ open, onClose, title, children, footer, wide, dirty }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean; dirty?: boolean }) {
  const box = useRef<HTMLDivElement>(null); const close = () => { if (!dirty || window.confirm('Discard what you have entered?')) onClose() }
  const latest = useRef(close); latest.current = close
  useEffect(() => {
    if (!open) return
    const before = document.activeElement as HTMLElement | null; const items = () => [...(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])]
    ;(box.current?.querySelector<HTMLElement>('[data-body] input,[data-body] select,[data-body] textarea') ?? items()[0])?.focus()
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return latest.current()
      if (e.key !== 'Tab') return
      const f = items(); const i = f.indexOf(document.activeElement as HTMLElement); if (!f.length) return
      if (e.shiftKey ? i <= 0 : i === f.length - 1 || i < 0) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus() }
    }
    window.addEventListener('keydown', h); return () => { window.removeEventListener('keydown', h); if (before?.isConnected) before.focus() }
  }, [open])
  if (!open) return null
  return <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
    <div className="absolute inset-0 bg-ink/50" onClick={close} />
    <div ref={box} className={cx('relative bg-panel rounded border border-line w-full max-h-[90vh] flex flex-col', wide ? 'max-w-3xl' : 'max-w-lg')}>
      <div className="flex items-center justify-between px-4 py-3 border-b border-line"><h2 className="font-semibold">{title}</h2><Button variant="ghost" size="icon" onClick={close} aria-label="Close"><X className="h-4 w-4" /></Button></div>
      <div className="p-4 overflow-auto" data-body>{children}</div>{footer && <div className="px-4 py-3 border-t border-line flex justify-end gap-2">{footer}</div>}</div></div>
}
export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', danger, onConfirm, onClose }: { open: boolean; title: string; message: ReactNode; confirmLabel?: string; danger?: boolean; onConfirm: () => Promise<void> | void; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  return <Modal open={open} onClose={onClose} title={title} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={async () => { setBusy(true); try { await onConfirm() } finally { setBusy(false) } }}>{confirmLabel}</Button></>}><div>{message}</div></Modal>
}

const inputCls = 'h-9 rounded border border-line bg-panel px-2.5 text-ink placeholder:text-mute hover:border-mute'
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, 'w-full', p.className)} />
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inputCls, 'pr-6 max-w-full', p.className)} />
export function FormRow({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return <label className="block mb-3 [&>select]:w-full"><span className="block text-[13px] font-semibold mb-1">{label}</span>{children}{error && <span role="alert" className="block text-[13px] text-bad mt-1">{error}</span>}</label>
}
export function EmptyState({ title, hint }: { title: string; hint?: string }) { return <div className="py-12 text-center"><p className="font-medium">{title}</p>{hint && <p className="text-mute mt-1">{hint}</p>}</div> }
export function DemoChip({ children = 'SIMULATED' }: { children?: string }) { return <span className="rounded border border-warn/60 bg-warn/10 px-1.5 py-0.5 text-[11px] font-semibold text-[#7a5000]">{children}</span> }

type Toast = { id: number; kind: 'ok' | 'err' | 'info'; text: string }
const ToastCtx = createContext<(kind: Toast['kind'], text: string) => void>(() => {})
export const useToast = () => useContext(ToastCtx)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const push = useCallback((kind: Toast['kind'], text: string) => { const id = Date.now() + Math.random(); setItems(i => [...i, { id, kind, text }]); setTimeout(() => setItems(i => i.filter(t => t.id !== id)), 4500) }, [])
  return <ToastCtx.Provider value={push}>{children}
    <div className="fixed bottom-4 right-4 z-[60] space-y-2 w-80 no-print" aria-live="polite">{items.map(t => <div key={t.id} className="bg-panel border border-line rounded px-3 py-2.5 flex gap-2 items-start">
      {t.kind === 'ok' ? <CheckCircle2 className="h-4 w-4 text-ok mt-0.5" /> : t.kind === 'err' ? <AlertTriangle className="h-4 w-4 text-bad mt-0.5" /> : <Info className="h-4 w-4 text-info mt-0.5" />}<span>{t.text}</span></div>)}</div></ToastCtx.Provider>
}
