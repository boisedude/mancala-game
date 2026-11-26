// The stones in one pit or store: small matte river stones lit from above, each with a
// fixed place and colour seeded by the pit and the stone's index, so a stone never moves
// once it has landed. Past one layer they pile on top of each other.

import type { CSSProperties } from 'react'

// ivory, warm grey, charcoal, terracotta
const TONES = ['#e4d9c3', '#9b9286', '#3c3f43', '#a65e41']

function noise(seed: number): number {
  let t = (seed + 0x6d2b79f5) | 0
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

interface Placement {
  x: number
  y: number
  tone: string
  scale: number
  z: number
}

/** Where stone k of a pile sits, in percent of the hollow. Depends only on (seed, k). */
function place(seed: number, k: number, perLayer: number, spreadX: number, spreadY: number): Placement {
  const layer = Math.floor(k / perLayer)
  const j = k % perLayer
  const r = (n: number) => noise(seed * 7919 + k * 104729 + n * 15485863)
  // Sunflower spiral with jitter: even coverage, never a grid
  const radius = Math.sqrt((j + 0.3 + r(1) * 0.55) / perLayer)
  const angle = j * 2.39996 + seed * 1.7 + layer * 1.1 + (r(2) - 0.5) * 0.9
  const x = 50 + Math.cos(angle) * radius * spreadX
  const y = 50 + Math.sin(angle) * radius * spreadY - layer * 4
  return {
    x,
    y,
    tone: TONES[Math.floor(r(3) * TONES.length)],
    scale: 0.88 + r(4) * 0.2 + layer * 0.04,
    z: layer * 100 + Math.round(y),
  }
}

interface StonesProps {
  count: number
  seed: number
  /** Stones per layer before the pile starts to stack */
  perLayer: number
  /** How far from the centre stones spread, in percent of the hollow */
  spreadX: number
  spreadY: number
  /** The most stones drawn; the count says the rest */
  max: number
  /** The newest this many stones are dropping in */
  landing?: number
  /** Stones just lifted out of this pit, drawn on their way out */
  lifting?: number
  /** All stones here are being gathered into a store */
  gathering?: boolean
}

export function Stones({
  count,
  seed,
  perLayer,
  spreadX,
  spreadY,
  max,
  landing = 0,
  lifting = 0,
  gathering = false,
}: StonesProps) {
  const shown = Math.min(count, max)
  const firstLanding = count - landing
  const stones = []
  for (let k = 0; k < Math.max(shown, Math.min(lifting, max)); k++) {
    const p = place(seed, k, perLayer, spreadX, spreadY)
    const isLifting = k >= shown
    const isLanding = !isLifting && k >= firstLanding
    const style = {
      '--x': `${p.x}%`,
      '--y': `${p.y}%`,
      '--tone': p.tone,
      '--s': p.scale,
      zIndex: p.z,
      animationDelay: isLanding && landing > 1 ? `${(k - firstLanding) * 18}ms` : undefined,
    } as CSSProperties
    stones.push(
      <span
        key={k}
        className="stone"
        data-motion={isLifting ? 'lift' : gathering ? 'gather' : isLanding ? 'land' : undefined}
        style={style}
      />
    )
  }
  return (
    <span className="stones" aria-hidden="true">
      {stones}
    </span>
  )
}
