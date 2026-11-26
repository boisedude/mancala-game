// The sowing animation as a list of board frames. The game state changes in one go when a
// move is played; these frames replay it stone by stone on top of the new state.

import type { Board, Move, Player } from '@/types/mancala.types'
import { P1_STORE, P2_STORE, getOppositePit } from '@/lib/mancalaRules'

export interface SowFrame {
  /** Pit counts shown during this frame */
  pits: number[]
  /** How long the frame stays up, in ms */
  ms: number
  /** Pit that just received stones in this frame, and how many */
  landed: number | null
  added: number
  /** Pits whose stones are being gathered into a store in this frame */
  gathering: number[]
  /** Whose store a capture gathers into; null when each side's stones go to their owner */
  gatherTo: Player | null
  /** The pit the move started from, and how many stones were lifted out of it */
  from: number
  lifted: number
}

/** Time for the two capture beats: the stones gather, then land in the store */
const GATHER_MS = 380
const SETTLE_MS = 220

export function buildSowFrames(before: Board, move: Move, after: Board, stepMs: number): SowFrame[] {
  if (stepMs <= 0) return []
  const pits = [...before.pits]
  const lifted = pits[move.pitIndex]
  const frame = (over: Partial<SowFrame>): SowFrame => ({
    pits: [...pits],
    ms: stepMs,
    landed: null,
    added: 0,
    gathering: [],
    gatherTo: null,
    from: move.pitIndex,
    lifted: 0,
    ...over,
  })

  pits[move.pitIndex] = 0
  const frames: SowFrame[] = [frame({ lifted })]

  const sown = move.affectedPits ?? []
  for (const pit of sown) {
    pits[pit]++
    frames.push(frame({ landed: pit, added: 1 }))
  }

  const store = move.player === 1 ? P1_STORE : P2_STORE
  if (move.capturedStones && sown.length > 0) {
    const last = sown[sown.length - 1]
    const opposite = getOppositePit(last)
    frames.push(frame({ gathering: [last, opposite], gatherTo: move.player, ms: GATHER_MS }))
    pits[last] = 0
    pits[opposite] = 0
    pits[store] += move.capturedStones
    frames.push(frame({ landed: store, added: move.capturedStones, ms: SETTLE_MS }))
  }

  // Game over: what is left on the board is swept into the stores
  if (pits.some((count, i) => count !== after.pits[i])) {
    const left = pits.flatMap((count, i) => (count > 0 && i !== P1_STORE && i !== P2_STORE ? [i] : []))
    if (left.length > 0) frames.push(frame({ gathering: left, ms: GATHER_MS }))
    pits.splice(0, pits.length, ...after.pits)
    frames.push(frame({ ms: SETTLE_MS }))
  }

  return frames
}

export function framesDuration(frames: SowFrame[]): number {
  return frames.reduce((total, frame) => total + frame.ms, 0)
}
