import { useEffect, useRef, useState } from 'react'
import { DEFAULT_SETTINGS, PRODUCTS } from '@/config/settings'

/** One load from Lagos to Abuja, moved along by scrolling. Distances are measured on the road network in src/data/geo. */
const LOADED = 33_000, DELIVERED = 32_610, KM = 748, PX = 7, SHORT = LOADED - DELIVERED
const ALLOWED = Math.round(LOADED * DEFAULT_SETTINGS.shortageTolerancePct.PMS / 100), WORTH = SHORT * PRODUCTS.PMS.price
const n = (x: number) => Math.round(x).toLocaleString('en-NG')
const STEPS = [
  { from: 0, title: 'Loaded in Lagos', text: "Someone requests the trip and someone else approves it. If the truck's papers have expired or it has a serious brake fault, it stays in the yard." },
  { from: .2, title: 'On the road to Abuja', text: 'The map shows where the truck should be by now, going by its schedule. If it runs late, it turns amber.' },
  { from: .72, title: 'Measured on arrival', text: "Someone records how much fuel came out of the tank. They can't approve their own figures." },
  { from: .9, title: 'Too much is missing', text: `A load this size can lose up to ${ALLOWED} litres and still be normal. This one lost ${SHORT}, worth ₦${n(WORTH)}, so it waits until someone records a cause.` },
]
const part = (p: number, a: number, b: number) => Math.min(1, Math.max(0, (p - a) / (b - a)))
const soft = (t: number) => t * t * (3 - 2 * t)
const SIGNS = [{ km: 105, rows: [['Ibadan', 30], ['Ilorin', 189]] }, { km: 245, rows: [['Ilorin', 49], ['Abuja', 503]] }, { km: 590, rows: [['Abuja', 158]] }]

const Wheel = ({ x }: { x: number }) => <g transform={`translate(${x} 262)`}><circle r="31" fill="#1C2321" /><g className="ld-wheel"><circle r="17" fill="#DBE2DF" /><circle r="5" fill="#1C2321" />{[0, 60, 120, 180, 240, 300].map(a => <circle key={a} r="2.6" cx={11 * Math.cos(a * Math.PI / 180)} cy={11 * Math.sin(a * Math.PI / 180)} fill="#54615C" />)}</g></g>

/** Side view, cut open so the fuel shows. The dipstick and the litre line make the L of the logo. */
function Tanker({ fuel }: { fuel: React.RefObject<SVGGElement | null> }) {
  return <svg viewBox="0 0 900 300" className="ld-truck" aria-hidden="true">
    <defs><clipPath id="barrel"><rect x="34" y="52" width="610" height="158" rx="79" /></clipPath></defs>
    <rect x="20" y="222" width="850" height="16" fill="#1C2321" /><rect x="34" y="52" width="610" height="158" rx="79" fill="#fff" />
    <g clipPath="url(#barrel)"><g ref={fuel}><path className="ld-wave" d="M-360 0 q30 -9 60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 V190 H-360Z" fill="#F07D1A" /></g>{[186, 338, 492].map(x => <rect key={x} x={x} y="52" width="4" height="158" fill="#1C2321" opacity=".16" />)}<rect x="34" y="66" width="610" height="12" fill="#fff" opacity=".45" /></g>
    <rect x="34" y="52" width="610" height="158" rx="79" fill="none" stroke="#1C2321" strokeWidth="7" />
    {[150, 302, 456, 560].map(x => <rect key={x} x={x} y="38" width="44" height="14" rx="4" fill="#1C2321" />)}
    <g stroke="#1C2321" strokeWidth="5"><path d="M264 30V204" />{[84, 108, 132, 156, 180].map((y, i) => <path key={y} d={`M264 ${y}h${i % 2 ? 24 : 15}`} />)}</g>
    <path d="M668 224V96q0-18 18-18h78q14 0 22 13l34 56 30 12q12 5 12 18v47Z" fill="#F07D1A" stroke="#1C2321" strokeWidth="7" strokeLinejoin="round" /><path d="M716 98h46q7 0 11 7l24 41H716Z" fill="#DBE2DF" stroke="#1C2321" strokeWidth="6" strokeLinejoin="round" />
    <rect x="846" y="182" width="18" height="20" rx="3" fill="#fff" stroke="#1C2321" strokeWidth="5" /><rect x="646" y="100" width="12" height="122" fill="#1C2321" />
    {[92, 162, 232, 620, 692, 808].map(x => <Wheel key={x} x={x} />)}
  </svg>
}
/** Land beside the road. Lagos has palms, the middle has the bridge over the Niger at Jebba, and Abuja has its rocks. */
const Palm = ({ x, s = 1 }: { x: number; s?: number }) => <g transform={`translate(${x} 300) scale(${s})`}><path d="M0 0q7-70-3-132" fill="none" stroke="#7F928A" strokeWidth="8" />{[-160, -125, -90, -55, -20, 15, 165].map(a => <path key={a} d="M0 0q34-20 64 8q-34-6-64-2Z" fill="#7F928A" transform={`translate(-3 -132) rotate(${a + 20})`} />)}</g>
const Tree = ({ x, s = 1 }: { x: number; s?: number }) => <g transform={`translate(${x} 300) scale(${s})`}><path d="M0 0V-58" stroke="#7F928A" strokeWidth="8" /><path d="M-62 -58q8-34 44-32q20-26 50-6q34-2 34 38Z" fill="#7F928A" /></g>

export function Haul() {
  const wrap = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null), fuel = useRef<SVGGElement>(null), big = useRef<HTMLSpanElement>(null), unit = useRef<HTMLSpanElement>(null); const [step, setStep] = useState(0)
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches; let raf = 0, p = -1
    const draw = () => {
      raf = 0; const w = wrap.current, s = stage.current; if (!w || !s) return
      const r = w.getBoundingClientRect(), want = part(-r.top, 0, r.height - innerHeight); p = p < 0 || still ? want : p + (want - p) * .16; if (Math.abs(want - p) < .0004) p = want; else raf = requestAnimationFrame(draw)
      const fill = soft(part(p, .02, .17)), drive = soft(part(p, .2, .7)), pour = soft(part(p, .74, .88)), km = drive * KM
      s.style.setProperty('--k', String(Math.max(.36, Math.min(innerWidth / 1240, innerHeight / 880, 1.35)))); s.style.setProperty('--go', `${-km * PX}px`); s.style.setProperty('--slow', `${-km * PX * .32}px`); s.style.setProperty('--turn', `${km * 78}deg`); s.style.setProperty('--slosh', `${Math.sin(km / 9) * 1.1 * (drive > 0 && drive < 1 ? 1 : 0)}deg`)
      fuel.current?.setAttribute('transform', `translate(${-(km * 3) % 120} ${212 - 128 * fill * (1 - pour)})`)
      const i = p >= STEPS[3].from ? 3 : p >= STEPS[2].from ? 2 : p >= STEPS[1].from ? 1 : 0; setStep(i)
      if (big.current && unit.current) { big.current.textContent = n(i === 0 ? LOADED * fill : i === 1 ? km : i === 2 ? DELIVERED * pour : SHORT); unit.current.textContent = ['litres loaded', `of ${KM} km`, 'litres delivered', 'litres missing'][i] }
    }
    const ask = () => { raf ||= requestAnimationFrame(draw) }; draw(); window.addEventListener('scroll', ask, { passive: true }); window.addEventListener('resize', ask)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', ask); window.removeEventListener('resize', ask) }
  }, [])
  const at = (km: number) => ({ left: `calc(50% + ${km * PX}px)` })
  return <section ref={wrap} className="ld-haul" aria-label="How one load is tracked"><div ref={stage} className="ld-stage">
    <div className="ld-words"><div className="ld-steps">{STEPS.map((s, i) => <div key={s.title} className={'ld-step' + (i === step ? ' on' : '')}><h2>{s.title}</h2><p>{s.text}</p></div>)}</div>
      <p className={'ld-count' + (step === 3 ? ' bad' : '')} aria-hidden="true"><span ref={big}>0</span><small ref={unit}>litres loaded</small></p></div>
    <div className="ld-land" aria-hidden="true">
      <svg className="ld-hills" viewBox="0 0 3600 300" width="3600" height="300"><path fill="#C2CDC8" d="M0 300V232q180-30 360-8t420-26 380 14 300-44 340 30 260-60q40-96 96-104t92 66q30 34 74 40t120-30q60-72 130-74t104 78q130 46 290 18t334 30V300Z" /></svg>
      <div className="ld-world">
        <svg className="ld-plants" viewBox="0 0 6200 300" width="6200" height="300" style={{ left: 'calc(50% - 500px)' }}><Palm x={60} s={1.1} /><Palm x={1010} /><Palm x={1100} s={1.25} /><Palm x={1420} s={.9} /><Tree x={1760} /><Tree x={2240} s={1.2} /><Tree x={2420} s={.8} /><Tree x={2780} s={1.1} /><Tree x={4300} s={.9} /><Tree x={4430} s={1.15} /><Tree x={4700} s={.8} /><Tree x={5240} s={1.1} /></svg>
        <div className="ld-gantry" style={at(0)}><i /><b>Apapa depot</b></div>
        <svg className="ld-bridge" viewBox="0 0 980 300" width="980" height="300" style={at(385)}><path d="M0 300L70 150H910L980 300M70 150L140 300L210 150L280 300L350 150L420 300L490 150L560 300L630 150L700 300L770 150L840 300L910 150" fill="none" stroke="#54615C" strokeWidth="10" strokeLinejoin="round" /></svg>
        <div className="ld-river" style={at(385)}><span>River Niger, Jebba</span></div>
        {SIGNS.map(s => <div key={s.km} className="ld-post" style={at(s.km)}><div>{s.rows.map(([a, b]) => <p key={a}><span>{a}</span><span>{b}</span></p>)}</div></div>)}
        <div className="ld-gantry end" style={at(KM)}><i /><b>Customer, Abuja</b></div>
      </div>
      <div className="ld-road"><i /></div><Tanker fuel={fuel} />
    </div>
    <p className="ld-note">One example load, using the demo's own limits and prices.</p></div></section>
}
