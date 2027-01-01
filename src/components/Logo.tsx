/**
 * The Litremark mark: a tanker barrel seen from behind. The gap forms an L, made by the dipstick and
 * the litre line it measures. Graduations are left out below 28px, where they would blur.
 */
export function LogoMark({ size = 32, cap = 'currentColor' }: { size?: number; cap?: string }) {
  return <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#F07D1A" d="M15.5 3.71A22 22 0 1 0 43.39 34.4H15.5Z" />
    <path fill={cap} d={size >= 28 ? 'M20.9 2.22A22 22 0 0 1 45.42 29H20.9V24.4H25.4V22.4H20.9V18.4H28.9V16.4H20.9V12.4H25.4V10.4H20.9Z' : 'M20.9 2.22A22 22 0 0 1 45.42 29H20.9Z'} />
  </svg>
}
export function Logo({ size = 32, sub }: { size?: number; sub?: string }) {
  return <span className="inline-flex items-center gap-2.5"><LogoMark size={size} />
    <span className="leading-none"><span className="block font-bold tracking-[-0.01em]" style={{ fontSize: size * 0.68 }}>Litremark</span>{sub && <span className="block text-[12px] text-mute mt-1">{sub}</span>}</span></span>
}
