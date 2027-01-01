/**
 * The Tankora mark: a tanker barrel seen from behind. The gap forms a T, made by the surface of the
 * product and the dipstick that measures it. Graduations are left out below 28px, where they would blur.
 */
export function LogoMark({ size = 32, cap = 'currentColor' }: { size?: number; cap?: string }) {
  return <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    <path fill={cap} d="M3.9 14.5C7.3 6.9 14.8 2 24 2S40.7 6.9 44.1 14.5Z" />
    <path fill="#F07D1A" d="M2.3 20H21.3V45.9C10.3 44.7 2 35.6 2 24C2 22.6 2.1 21.3 2.3 20Z" />
    <path fill="#F07D1A" d={size >= 28 ? 'M26.7 20H45.7C45.9 21.3 46 22.6 46 24C46 35.6 37.7 44.7 26.7 45.9V39.6H31V37.6H26.7V33.6H34.5V31.6H26.7V27.6H31V25.6H26.7Z' : 'M26.7 20H45.7C45.9 21.3 46 22.6 46 24C46 35.6 37.7 44.7 26.7 45.9Z'} />
  </svg>
}
export function Logo({ size = 32, sub }: { size?: number; sub?: string }) {
  return <span className="inline-flex items-center gap-2.5"><LogoMark size={size} />
    <span className="leading-none"><span className="block font-bold tracking-[-0.01em]" style={{ fontSize: size * 0.68 }}>Tankora</span>{sub && <span className="block text-[12px] text-mute mt-1">{sub}</span>}</span></span>
}
