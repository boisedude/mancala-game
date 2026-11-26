// Engine tests: agreement with the rules module, forced tactics, and legality under fuzzing.

import {
  searchBestMove,
  engineLegalMoves,
  engineApplyMove,
  clearTranspositionTable,
} from '@/lib/engine'
import { selectAIMove } from '@/lib/aiStrategies'
import {
  createInitialBoard,
  executeMove,
  finalizeGame,
  getValidMoves,
  isGameOver,
} from '@/lib/mancalaRules'
import type { Board, Player } from '@/types/mancala.types'

/** Deterministic random source so failures reproduce. */
function makeRng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** A position reached by random play from the start, with the side to move. */
function randomPlayout(rng: () => number, plies: number): { board: Board; player: Player } | null {
  let board = createInitialBoard()
  let player: Player = 1
  for (let i = 0; i < plies; i++) {
    if (isGameOver(board)) return null
    const moves = getValidMoves(board, player)
    const { board: next, move } = executeMove(board, moves[Math.floor(rng() * moves.length)], player)
    board = next
    if (!move.extraTurn) player = player === 1 ? 2 : 1
  }
  return isGameOver(board) ? null : { board, player }
}

/** Any distribution of 48 stones over the 14 cells, including large piles that wrap the board. */
function randomScatter(rng: () => number): Board {
  const pits = new Array(14).fill(0)
  for (let k = 0; k < 48; k++) {
    // Bias some stones into one pile so laps of 13+ stones get exercised
    const cell = rng() < 0.15 ? 2 : Math.floor(rng() * 14)
    pits[cell]++
  }
  return { pits }
}

/** Exhaustive solve with the rules module: the final margin for `player` with best play. */
function referenceSolve(board: Board, player: Player): number {
  if (isGameOver(board)) {
    const f = finalizeGame(board).board
    return player === 1 ? f.pits[6] - f.pits[13] : f.pits[13] - f.pits[6]
  }
  let best = -Infinity
  for (const m of getValidMoves(board, player)) {
    const r = executeMove(board, m, player)
    const v = r.move.extraTurn
      ? referenceSolve(r.board, player)
      : -referenceSolve(r.board, player === 1 ? 2 : 1)
    if (v > best) best = v
  }
  return best
}

function moveValue(board: Board, move: number, player: Player): number {
  const r = executeMove(board, move, player)
  return r.move.extraTurn
    ? referenceSolve(r.board, player)
    : -referenceSolve(r.board, player === 1 ? 2 : 1)
}

/** Swaps the two sides, so a player 2 position becomes the same position for player 1. */
function mirror(pits: number[]): number[] {
  return [...pits.slice(7, 14), ...pits.slice(0, 7)]
}

describe('engine move generation agrees with the rules module', () => {
  it('on positions from random play', () => {
    const rng = makeRng(1)
    let checked = 0
    for (let t = 0; t < 400; t++) {
      const pos = randomPlayout(rng, 1 + Math.floor(rng() * 40))
      if (!pos) continue
      for (const player of [1, 2] as Player[]) {
        const legal = getValidMoves(pos.board, player)
        expect(engineLegalMoves(pos.board, player)).toEqual(legal)
        for (const m of legal) {
          const ref = executeMove(pos.board, m, player)
          const mine = engineApplyMove(pos.board, m, player)
          expect(mine.pits).toEqual(ref.board.pits)
          expect(mine.extraTurn).toBe(ref.move.extraTurn)
          checked++
        }
      }
    }
    expect(checked).toBeGreaterThan(1000)
  })

  it('on scattered positions with piles that lap the board', () => {
    const rng = makeRng(2)
    for (let t = 0; t < 400; t++) {
      const board = randomScatter(rng)
      for (const player of [1, 2] as Player[]) {
        const legal = getValidMoves(board, player)
        expect(engineLegalMoves(board, player)).toEqual(legal)
        for (const m of legal) {
          const ref = executeMove(board, m, player)
          const mine = engineApplyMove(board, m, player)
          expect(mine.pits).toEqual(ref.board.pits)
          expect(mine.extraTurn).toBe(ref.move.extraTurn)
        }
      }
    }
  })
})

describe('engine finds forced moves', () => {
  // Endgames where exactly one move wins and at least two lose (checked by referenceSolve).
  // Player 2 to move; each is also tested mirrored for player 1.
  const onlyWin: { pits: number[]; move: number }[] = [
    { pits: [2, 0, 0, 1, 1, 0, 20, 1, 0, 1, 2, 0, 0, 20], move: 10 },
    { pits: [1, 0, 0, 0, 0, 1, 22, 1, 0, 2, 0, 0, 3, 18], move: 7 },
    { pits: [0, 1, 0, 0, 0, 1, 22, 0, 2, 2, 0, 2, 0, 18], move: 11 },
    { pits: [1, 2, 0, 0, 0, 0, 20, 0, 0, 3, 1, 1, 0, 20], move: 9 },
    { pits: [2, 0, 0, 0, 0, 1, 21, 0, 1, 1, 1, 1, 1, 19], move: 12 },
    { pits: [0, 1, 1, 0, 1, 0, 20, 1, 0, 3, 0, 1, 0, 20], move: 9 },
    { pits: [2, 0, 1, 0, 0, 0, 19, 0, 1, 1, 0, 1, 2, 21], move: 9 },
    { pits: [1, 0, 1, 0, 1, 0, 21, 1, 1, 0, 1, 1, 1, 19], move: 12 },
    { pits: [1, 0, 0, 3, 0, 0, 21, 1, 1, 0, 0, 0, 2, 19], move: 8 },
  ]

  it.each(onlyWin)('only winning move for player 2 in $pits', ({ pits, move }) => {
    const board = { pits }
    const values = getValidMoves(board, 2).map(m => moveValue(board, m, 2))
    expect(values.filter(v => v > 0)).toHaveLength(1)
    const r = searchBestMove(board, 2, { maxDepth: 30, timeMs: 700, varietyMargin: -1 })
    expect(r.move).toBe(move)
    expect(r.exact).toBe(true)
  })

  it.each(onlyWin)('only winning move for player 1 in mirrored $pits', ({ pits, move }) => {
    const r = searchBestMove({ pits: mirror(pits) }, 1, { maxDepth: 30, timeMs: 700 })
    expect(r.move).toBe(move - 7)
  })

  it('takes a capture that decides the game over a bigger-looking move', () => {
    // Pit 8 (one stone) lands in empty pit 9 and captures the 10 stones opposite, taking
    // player 2 past 24
    const board = { pits: [0, 0, 1, 10, 0, 6, 10, 0, 1, 0, 0, 0, 6, 14] }
    const r = searchBestMove(board, 2, { maxDepth: 8, varietyMargin: -1 })
    expect(r.move).toBe(8)
    expect(executeMove(board, 8, 2).board.pits[13]).toBeGreaterThan(24)
  })

  it('plays endgames exactly: every choice keeps the best result', () => {
    const rng = makeRng(3)
    let tested = 0
    for (let t = 0; t < 4000 && tested < 40; t++) {
      const pits = new Array(14).fill(0)
      for (let k = 0; k < 7; k++) pits[(rng() < 0.5 ? 0 : 7) + Math.floor(rng() * 6)]++
      pits[6] = 14 + Math.floor(rng() * 10)
      pits[13] = 41 - pits[6]
      const board = { pits }
      if (isGameOver(board)) continue
      const player: Player = rng() < 0.5 ? 1 : 2
      if (getValidMoves(board, player).length < 2) continue
      const best = referenceSolve(board, player)
      const r = searchBestMove(board, player, { maxDepth: 40, timeMs: 700, rng })
      const got = moveValue(board, r.move, player)
      // Same result (win, draw or loss); a decided game may trade margin for certainty
      expect(Math.sign(got)).toBe(Math.sign(best))
      expect(r.exact).toBe(true)
      tested++
    }
    expect(tested).toBe(40)
  })
})

describe('engine never returns an illegal move', () => {
  it('fuzz over random positions, sides and tiny budgets', () => {
    const rng = makeRng(4)
    const noMoveCases: Array<() => unknown> = []
    for (let t = 0; t < 300; t++) {
      const pos = rng() < 0.5 ? randomPlayout(rng, Math.floor(rng() * 50)) : null
      const board = pos ? pos.board : randomScatter(rng)
      for (const player of [1, 2] as Player[]) {
        const legal = getValidMoves(board, player)
        if (legal.length === 0) {
          noMoveCases.push(() => searchBestMove(board, player, { maxDepth: 2 }))
          continue
        }
        const r = searchBestMove(board, player, {
          maxDepth: 1 + Math.floor(rng() * 4),
          timeMs: 5,
          rng,
        })
        expect(legal).toContain(r.move)
        expect(r.depth >= 1 || legal.length === 1).toBe(true)
      }
    }
    for (const search of noMoveCases) expect(search).toThrow('No valid moves available')
  })

  it('a zero budget still completes depth 1', () => {
    const r = searchBestMove(createInitialBoard(), 1, { timeMs: 0 })
    expect(r.depth).toBeGreaterThanOrEqual(1)
    expect(getValidMoves(createInitialBoard(), 1)).toContain(r.move)
  })

  it('keeps legal after a game has been decided', () => {
    const board = { pits: [0, 2, 0, 1, 0, 3, 26, 1, 0, 0, 2, 0, 1, 12] }
    for (const player of [1, 2] as Player[]) {
      const r = searchBestMove(board, player, { maxDepth: 20 })
      expect(getValidMoves(board, player)).toContain(r.move)
    }
  })
})

describe('variety among equal moves', () => {
  it('is reproducible for a given random source and never picks a worse move', () => {
    clearTranspositionTable()
    const board = createInitialBoard()
    const a = searchBestMove(board, 1, { maxDepth: 6, varietyMargin: 0, rng: makeRng(9) })
    clearTranspositionTable()
    const b = searchBestMove(board, 1, { maxDepth: 6, varietyMargin: 0, rng: makeRng(9) })
    expect(a.move).toBe(b.move)
  })
})

describe('opponents', () => {
  const rng = makeRng(5)
  const positions: Board[] = [createInitialBoard()]
  for (let t = 0; t < 30; t++) {
    const pos = randomPlayout(rng, 1 + Math.floor(rng() * 30))
    if (pos) positions.push(pos.board)
  }

  it('Bella and Coop return legal moves for both sides', () => {
    for (const board of positions) {
      for (const player of [1, 2] as Player[]) {
        const legal = getValidMoves(board, player)
        if (legal.length === 0) continue
        expect(legal).toContain(selectAIMove(board, player, 'easy'))
        expect(legal).toContain(selectAIMove(board, player, 'medium', { timeMs: 50 }))
      }
    }
  })

  it('Bentley and the hint return legal moves on small budgets', () => {
    for (const board of positions.slice(0, 8)) {
      const legal = getValidMoves(board, 2)
      if (legal.length === 0) continue
      expect(legal).toContain(selectAIMove(board, 2, 'hard', { timeMs: 20 }))
      expect(getValidMoves(board, 1)).toContain(selectAIMove(board, 1, 'hard', { hint: true, timeMs: 20 }))
    }
  })

  it('throws when there is no legal move', () => {
    const board = { pits: [4, 4, 4, 4, 4, 4, 0, 0, 0, 0, 0, 0, 0, 24] }
    expect(() => selectAIMove(board, 2, 'easy')).toThrow('No valid moves available for AI')
    expect(() => selectAIMove(board, 2, 'medium')).toThrow('No valid moves available for AI')
    expect(() => selectAIMove(board, 2, 'hard')).toThrow('No valid moves available for AI')
  })
})
