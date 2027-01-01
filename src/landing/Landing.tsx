import { useEffect, useRef, useState } from 'react'
import '@fontsource/overpass/latin-800.css'
import './landing.css'
import { useAuth } from '@/app/auth'
import { Logo } from '@/components/Logo'
import { COMPANY, SOURCE } from '@/config/brand.tokens'
import { DEMO_ROLES } from '@/domain/demo'
import { CountrySign } from './CountrySign'
import { Haul } from './Haul'
import film from './media/map.mp4'
import poster from './media/map.webp'
import losses from './media/losses.webp'
import dispatch from './media/dispatch.webp'

/** Set once someone has been inside, so "Switch role" brings them back to the choice and not to the top. */
let visited = false
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const Arrow = ({ turn = 0 }: { turn?: number }) => <svg viewBox="0 0 40 40" className="ld-arrow" style={{ rotate: `${turn}deg` }} aria-hidden="true"><path d="M20 3L35 19H25V37H15V19H5Z" fill="currentColor" /></svg>

/** Plays only while it can be seen, and is not downloaded before that. */
function Film() {
  const v = useRef<HTMLVideoElement>(null); const [near, setNear] = useState(false), [on, setOn] = useState(!calm())
  useEffect(() => { const e = v.current!; const io = new IntersectionObserver(x => { if (x[0].isIntersecting) setNear(true); if (x[0].isIntersecting && on) e.play().catch(() => {}); else e.pause() }, { rootMargin: '200px' }); io.observe(e); return () => io.disconnect() }, [on, near])
  return <div className="ld-film"><video ref={v} src={near ? film : undefined} poster={poster} muted loop playsInline preload="none" width={1440} height={810} aria-label="The live map, moving from the whole country down to the Lagos depot" />
    <button type="button" onClick={() => setOn(!on)}>{on ? 'Pause' : 'Play'}</button></div>
}

export default function Landing() {
  const { enter, demo, notice } = useAuth(); const [busy, setBusy] = useState(''), [error, setError] = useState(''); const pick = useRef<HTMLElement>(null)
  useEffect(() => { if (visited) pick.current?.scrollIntoView() }, [])
  const go = async (role: string) => { if (busy) return; setBusy(role); setError(''); try { await enter('try', { role }); visited = true; window.scrollTo(0, 0) } catch (e) { setError((e as Error).message); setBusy('') } }
  const roles = () => pick.current?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' })
  return <div className="ld">
    <header className="ld-hero"><div className="ld-sign"><CountrySign />
      <div className="ld-top"><Logo size={36} /><a href={COMPANY.url}>Built by {COMPANY.name}</a></div>
      <div className="ld-head"><h1>Know where every litre went.</h1><p>Litremark follows each tanker load from the depot to the customer, and shows what went missing on the way.</p>
        <div className="ld-acts"><button type="button" className="ld-plate" disabled={!!busy} onClick={() => go('superadmin')}>{busy === 'superadmin' ? 'Opening…' : 'Open the demo'}</button><button type="button" className="ld-link" onClick={roles}>Choose a role first</button></div>
        {error && <p role="alert" className="ld-error">{error}</p>}</div></div></header>
    <main>
      <Haul />
      <section className="ld-product"><div className="ld-wrap"><h2>The whole fleet on one map</h2><p>Satellite pictures, 3D buildings and real highways. Save a theft report, an incident or a trip, and it appears on the map.</p></div>
        <Film />
        <div className="ld-wrap ld-pair"><figure><img src={losses} width={1440} height={900} loading="lazy" alt="Losses page with the value of shortages, their trend and their causes" /><figcaption><h3>Losses, with a reason for each</h3>Normal variance is kept apart from real shortages, so attention goes to the loads that need it.</figcaption></figure>
          <figure><img src={dispatch} width={1440} height={900} loading="lazy" alt="Dispatch page with trips waiting for approval" /><figcaption><h3>Approvals that need two people</h3>The person who asks for a trip never approves it. Every decision is kept in the audit log.</figcaption></figure></div></section>
      <section ref={pick} className="ld-try"><div className="ld-wrap"><h2>Which way in?</h2>{notice && <p role="status"><b>{notice}</b></p>}<p>{demo === 'own' ? 'There is no password and every record is made up. You get your own private copy, and reloading the page starts it fresh.' : 'There is no password and every record is made up. Other visitors can see what you enter, so leave out real names. Everything starts fresh at 3 am, Lagos time.'}</p>
        <div className="ld-junction">{DEMO_ROLES.map((r, i) => <button key={r.role} type="button" disabled={!!busy} onClick={() => go(r.role)}><Arrow turn={[0, 45, 90][i]} /><b>{busy === r.role ? 'Opening…' : r.name}</b><span>{r.about}</span></button>)}</div><div className="ld-legs" aria-hidden="true"><i /><i /></div></div></section>
    </main>
    <footer className="ld-foot"><div className="ld-wrap"><div><Logo size={32} /><p>Operations software for petroleum haulage in Nigeria. This is a demo, and no real company's records are shown.</p></div>
      <div><p className="ld-by">Designed and built by<br /><a href={COMPANY.url}>{COMPANY.name}</a></p><p><a href={SOURCE}>See the code on GitHub</a></p></div>
      <p className="ld-credit">Map: © OpenStreetMap contributors, OpenFreeMap, OpenMapTiles. Satellite: Sentinel-2 cloudless by EOX, contains modified Copernicus Sentinel data 2016 and 2017.</p></div></footer>
  </div>
}
