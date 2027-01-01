import { DEFINITIONS } from '@/domain/metrics'
/** What each figure counts, next to the figures themselves. */
export function Definitions() {
  return <details className="mt-6 max-w-4xl"><summary className="cursor-pointer font-semibold">How these figures are worked out</summary>
    <dl className="mt-3 grid sm:grid-cols-[180px_1fr] gap-x-6 gap-y-2">{DEFINITIONS.map(([k, v]) => <div key={k} className="contents"><dt className="font-semibold">{k}</dt><dd className="text-mute max-w-[70ch] mb-2 sm:mb-0">{v}</dd></div>)}</dl></details>
}
