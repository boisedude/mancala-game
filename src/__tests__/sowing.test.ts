// The sowing animation replays a move: every frame keeps all 48 stones, and the last frame is
// the position the rules produced.

import { buildSowFrames, framesDuration } from '@/lib/sowing'
import { createInitialBoard, executeMove, finalizeGame, isGameOver } from '@/lib/mancalaRules'
import type { Board, Player } from '@/types/mancala.types'

function replay(board: Board, pit: number, player: Player, stepMs = 125) {
  const { board: after, move } = executeMove(board, pit, player)
  const final = isGameOver(after) ? finalizeGame(after).board : after
  return { frames: buildSowFrames(board, move, final, stepMs), final, move }
}

const total = (pits: number[]) => pits.reduce((a, b) => a + b, 0)

describe('sowing frames', () => {
  it('lifts the pit, then lands one stone per pit in order', () => {
    const { frames, final } = replay(createInitialBoard(), 0, 1)
    expect(frames[0].lifted).toBe(4)
    expect(frames[0].pits[0]).toBe(0)
    expect(frames.slice(1).map(f => f.landed)).toEqual([1, 2, 3, 4])
    // While stones are in the hand the board is short by exactly those stones
    frames.forEach((frame, i) => expect(total(frame.pits)).toBe(48 - (i === 0 ? 4 : 4 - i)))
    expect(frames[frames.length - 1].pits).toEqual(final.pits)
    expect(framesDuration(frames)).toBe(5 * 125)
  })

  it('gathers both pits of a capture into the mover\'s store', () => {
    const board = { pits: [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0] }
    // Pit 1 sows into empty pit 2, opposite pit 10 holds 5
    const { frames, final, move } = replay(board, 1, 1)
    expect(move.capturedStones).toBe(6)
    const gather = frames.find(f => f.gathering.length > 0)!
    expect(gather.gathering).toEqual([2, 10])
    expect(gather.gatherTo).toBe(1)
    expect(frames[frames.length - 1].pits).toEqual(final.pits)
  })

  it('sweeps what is left into the stores when the game ends', () => {
    const board = { pits: [0, 0, 0, 0, 0, 1, 20, 3, 0, 0, 0, 0, 0, 24] }
    const { frames, final } = replay(board, 5, 1)
    expect(frames[frames.length - 1].pits).toEqual(final.pits)
    expect(frames.some(f => f.gathering.includes(7))).toBe(true)
  })

  it('has no frames when animation is off', () => {
    expect(replay(createInitialBoard(), 2, 1, 0).frames).toEqual([])
  })
})
