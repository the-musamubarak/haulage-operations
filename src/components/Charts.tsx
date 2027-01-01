import { Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts'

/** Categorical order checked for colour-blind separation. Red is kept for things that are wrong. */
export const C = { brand: '#008060', accent: '#E07A1F', blue: '#3E6FB0', plum: '#A23B72', bad: '#B3261E', ink: '#1C2321' }
export const SEV: Record<string, string> = { Critical: C.bad, High: '#D9652B', Medium: '#D9A441', Low: '#6FAE8F' }
const PAL = [C.brand, C.accent, C.blue, C.plum]
const axis = { fontSize: 12, fill: '#54615C' }; const GRID = '#E1E7E4'
const tip = { contentStyle: { borderRadius: 5, border: '1px solid #D0D8D4', fontSize: 13 }, cursor: { fill: 'rgba(28,35,33,.05)' } }
const legend = <Legend iconType="square" iconSize={9} wrapperStyle={{ fontSize: 12 }} formatter={(v: string) => <span style={{ color: '#1C2321' }}>{v}</span>} />
export interface Series { key: string; name: string; color?: string }

function Box({ h, children }: { h: number; children: React.ReactElement }) { return <div style={{ height: h }} className="px-2"><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></div> }
const Caption = ({ children }: { children: string }) => <p className="px-4 pt-1 pb-1 text-[12px] text-mute">{children}</p>

/** Bars over time. Measures on a different scale get their own panel below on the same months, never a second axis. */
export function Trend({ data, bars, lines = [], h = 230, note }: { note?: string; data: any[]; bars: Series[]; lines?: Series[]; h?: number }) {
  const split = lines.length > 0; const top = split ? Math.round(h * 0.62) : h; const m = { top: 8, right: 14, left: -8, bottom: 0 }
  return <div className="pb-3">
    {split && <Caption>{bars[0].name}</Caption>}
    <Box h={top}><BarChart data={data} margin={m} barGap={2}><CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: GRID }} /><YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} />
      <Tooltip {...tip} />{bars.length > 1 && legend}{bars.map((b, i) => <Bar key={b.key} dataKey={b.key} name={b.name} fill={b.color ?? PAL[i]} isAnimationActive={false} maxBarSize={24} radius={[4, 4, 0, 0]} />)}</BarChart></Box>
    {lines.map((l, i) => <div key={l.key}><Caption>{l.name}</Caption><Box h={Math.round(h * 0.45)}><LineChart data={data} margin={m}><CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: GRID }} /><YAxis tick={axis} tickLine={false} axisLine={false} tickCount={4} />
      <Tooltip {...tip} cursor={{ stroke: '#54615C' }} /><Line dataKey={l.key} name={l.name} stroke={l.color ?? PAL[i + 2]} strokeWidth={2} dot={{ r: 3, strokeWidth: 0, fill: l.color ?? PAL[i + 2] }} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} type="linear" isAnimationActive={false} /></LineChart></Box></div>)}
    {note && <p className="px-4 pt-1 text-[12px] text-mute">{note}</p>}
  </div>
}
/** Ranked bars. Every row is labelled and carries its value, so the height grows with the data. */
export function HBars({ data, color = C.brand, colors }: { data: { name: string; value: number }[]; color?: string; colors?: Record<string, string> }) {
  if (!data.length) return <p className="px-4 pb-4 text-mute">Nothing recorded in this period.</p>
  return <div className="pb-3"><Box h={data.length * 28 + 10}><BarChart data={data} layout="vertical" margin={{ top: 2, right: 40, left: 8, bottom: 0 }}><XAxis type="number" hide /><YAxis type="category" dataKey="name" width={160} interval={0} tick={axis} tickLine={false} axisLine={{ stroke: GRID }} />
    <Tooltip {...tip} /><Bar dataKey="value" name="Count" fill={color} radius={[0, 4, 4, 0]} isAnimationActive={false} maxBarSize={16}>{colors && data.map(d => <Cell key={d.name} fill={colors[d.name] ?? color} />)}<LabelList dataKey="value" position="right" style={{ fontSize: 12, fill: '#1C2321' }} /></Bar></BarChart></Box></div>
}
