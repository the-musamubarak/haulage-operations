export interface SeedPreset { key: string; label: string; seed: number; vehicles: number; months: number }
export const PRESETS: SeedPreset[] = [
  { key: 'lite', label: 'Lite (60 vehicles, 6 months)', seed: 20260101, vehicles: 60, months: 6 },
  { key: 'standard', label: 'Standard (150 vehicles, 12 months)', seed: 20260101, vehicles: 150, months: 12 },
]
