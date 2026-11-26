// Kalah search engine for Bentley (and, at a fixed shallow depth, Coop).
//
// Rules matched exactly to mancalaRules.ts: six pits a side, sow counter-clockwise skipping the
// opponent's store, an extra turn when the last stone lands in your own store, a capture when the
// last stone lands in an empty pit on your side and the opposite pit holds stones, and the game
// ends as soon as either side's pits are empty, each side's remaining stones going to its owner.
//
// Representation: one flat Uint8Array holding a 14-cell board per ply (same indexing as the rules
// module: 0-5 player 1 pits, 6 player 1 store, 7-12 player 2 pits, 13 player 2 store). A move copies
// the 14 cells to the next ply and sows there, so unmake is free.
//
// Search: negamax with alpha-beta, principal variation search, iterative deepening against a
// wall-clock budget, a fixed-size Zobrist transposition table in typed arrays, and move ordering by
// TT move, extra-turn moves (nearest the store first), captures (largest first), then pits nearest
// the store. An extra-turn move does not use up depth and does not flip the sign (the same side
// moves again). Subtrees resolved with no heuristic leaf are stored as solved, so the endgame is
// solved exactly once it fits in the budget. A store holding more than 24 stones ends the search
// as a win (margin only as a tie-break); once a loss is proven, Bentley plays for the smallest loss.

import type { Board, Player } from '@/types/mancala.types'

export interface SearchOptions {
  /** Wall-clock budget in milliseconds. Depth 1 always completes regardless. */
  timeMs?: number
  /** Deepest iteration to run (default 99). */
  maxDepth?: number
  /** Node cap, for deterministic tests. */
  maxNodes?: number
  /**
   * Root moves scoring within this many centi-stones of the best are candidates; one is picked at
   * random. 0 means only moves the search proves exactly equal. Negative disables variety.
   */
  varietyMargin?: number
  /** Random source for the variety pick (default Math.random). */
  rng?: () => number
  /** Clear the transposition table before searching (used by Coop so he gains nothing from it). */
  clearTT?: boolean
  /** Called after each completed iteration (for benchmarks). */
  onIteration?: (depth: number, score: number, nodes: number, ms: number) => void
}

export interface SearchResult {
  move: number
  score: number
  depth: number
  nodes: number
  exact: boolean
  timeMs: number
}

const STONES = 48
const MAX_PLY = 160
const INF = 1_000_000
const WIN = 100_000
/** Depth recorded for entries whose subtree contained no heuristic leaf. */
const SOLVED = 250

// ---------------------------------------------------------------------------------------------
// Zobrist keys (two 32-bit halves), xorshift-seeded so they are identical in every run.

let seed = 0x9e3779b9 | 0
function rand32(): number {
  seed ^= seed << 13
  seed ^= seed >>> 17
  seed ^= seed << 5
  return seed | 0
}
const ZLO = new Int32Array(14 * (STONES + 1))
const ZHI = new Int32Array(14 * (STONES + 1))
for (let i = 0; i < ZLO.length; i++) {
  ZLO[i] = rand32()
  ZHI[i] = rand32()
}
const SIDE_LO = rand32()
const SIDE_HI = rand32()
// Mixed into the key when the decided-game cutoff is off, since values then mean something else
const MODE_LO = rand32()
const MODE_HI = rand32()

// ---------------------------------------------------------------------------------------------
// Transposition table.

const TT_BITS = 20
const TT_SIZE = 1 << TT_BITS
const TT_MASK = TT_SIZE - 1
// Four 32-bit slots per entry, so one probe touches one cache line:
// [key high half, value, depth | flag << 8 | (move + 1) << 10 | generation << 16, unused].
// flag: 0 empty, 1 exact, 2 lower bound, 3 upper bound.
const tt = new Int32Array(TT_SIZE * 4)
let generation = 0

export function clearTranspositionTable(): void {
  tt.fill(0)
}

// ---------------------------------------------------------------------------------------------
// Search state.

const B = new Uint8Array(14 * (MAX_PLY + 2))
const sideAt = new Uint8Array(MAX_PLY + 2)
const moveBuf = new Int8Array(MAX_PLY * 6)
const scoreBuf = new Int32Array(MAX_PLY * 6)

let nodes = 0
let horizon = 0 // heuristic leaves (or heuristic TT cutoffs) seen so far
let stopped = false
let deadline = 0
let nodeLimit = Infinity
let checkTime = false
let decidedCutoff = true

const now: () => number =
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? () => performance.now()
    : () => Date.now()

/** Sow pit p for side s on the board at offset o. Returns 1 on an extra turn, else 0. */
function sow(o: number, p: number, s: number): number {
  let n = B[o + p]
  B[o + p] = 0
  const skip = s === 0 ? 13 : 6
  let i = p
  if (n >= 13) {
    // Whole laps: every cell except the skipped store gets one stone per lap
    const laps = (n / 13) | 0
    for (let c = 0; c < 14; c++) if (c !== skip) B[o + c] += laps
    n -= laps * 13
  }
  while (n > 0) {
    i++
    if (i === 14) i = 0
    if (i === skip) continue
    B[o + i]++
    n--
  }
  const store = s === 0 ? 6 : 13
  if (i === store) return 1
  const own = s === 0 ? i < 6 : i >= 7 && i <= 12
  if (own && B[o + i] === 1 && B[o + 12 - i] > 0) {
    B[o + store] += B[o + 12 - i] + 1
    B[o + i] = 0
    B[o + 12 - i] = 0
  }
  return 0
}

let hashHiOut = 0
/** Low half of the Zobrist key; the high half is left in hashHiOut. */
function hashOf(o: number, s: number): number {
  let lo = s === 1 ? SIDE_LO : 0
  let hi = s === 1 ? SIDE_HI : 0
  if (!decidedCutoff) {
    lo ^= MODE_LO
    hi ^= MODE_HI
  }
  for (let c = 0, z = 0; c < 14; c++, z += STONES + 1) {
    const k = z + B[o + c]
    lo ^= ZLO[k]
    hi ^= ZHI[k]
  }
  hashHiOut = hi
  return lo
}

/** Final value for stm once the game is over (remaining stones swept to their owners). */
function finalValue(margin: number): number {
  if (margin > 0) return WIN + margin
  if (margin < 0) return -WIN + margin
  return 0
}

/** Static evaluation in centi-stones from the side to move's point of view. */
function evaluate(o: number, s: number): number {
  const mb = s === 0 ? 0 : 7
  const ob = 7 - mb
  let mySeeds = 0
  let opSeeds = 0
  let myExtra = 0
  let opExtra = 0
  let myCap = 0
  let opCap = 0
  for (let i = 0; i < 6; i++) {
    const n = B[o + mb + i]
    const m = B[o + ob + i]
    mySeeds += n
    opSeeds += m
    if (n === 6 - i) myExtra++
    if (m === 6 - i) opExtra++
    if (n > 0 && i + n < 6) {
      const j = i + n
      if (B[o + mb + j] === 0) {
        const g = B[o + 12 - (mb + j)]
        if (g > 0 && g + 1 > myCap) myCap = g + 1
      }
    }
    if (m > 0 && i + m < 6) {
      const j = i + m
      if (B[o + ob + j] === 0) {
        const g = B[o + 12 - (ob + j)]
        if (g > 0 && g + 1 > opCap) opCap = g + 1
      }
    }
  }
  const inPlay = mySeeds + opSeeds
  // Stones on a side go to its owner at the end; that matters more as the board empties
  const seedWeight = (20 + (40 * (STONES - inPlay)) / STONES) | 0
  let v = 100 * (B[o + mb + 6] - B[o + ob + 6])
  v += seedWeight * (mySeeds - opSeeds)
  v += 45 * (myExtra > 2 ? 2 : myExtra) - 20 * (opExtra > 2 ? 2 : opExtra)
  v += 40 * myCap - 25 * opCap
  return v
}

function negamax(ply: number, depth: number, alpha: number, beta: number): number {
  const o = ply * 14
  const s = sideAt[ply]
  nodes++
  if (checkTime && (nodes & 1023) === 0 && (now() > deadline || nodes > nodeLimit)) stopped = true
  if (stopped) return 0

  const mb = s === 0 ? 0 : 7
  const ob = 7 - mb
  const myStore = B[o + mb + 6]
  const opStore = B[o + ob + 6]
  let mySeeds = 0
  let opSeeds = 0
  for (let i = 0; i < 6; i++) {
    mySeeds += B[o + mb + i]
    opSeeds += B[o + ob + i]
  }
  if (mySeeds === 0 || opSeeds === 0) {
    return finalValue(myStore + mySeeds - opStore - opSeeds)
  }
  if (decidedCutoff) {
    if (myStore * 2 > STONES) return WIN + myStore - opStore
    if (opStore * 2 > STONES) return -WIN + myStore - opStore
  }
  if (depth <= 0 || ply >= MAX_PLY) {
    horizon++
    return evaluate(o, s)
  }

  const lo = hashOf(o, s)
  const hi = hashHiOut
  const idx = (lo & TT_MASK) << 2
  let ttMv = -1
  const meta = tt[idx + 2]
  const metaFlag = (meta >>> 8) & 3
  if (metaFlag !== 0 && tt[idx] === hi) {
    ttMv = ((meta >>> 10) & 15) - 1
    const d = meta & 255
    if (d >= depth) {
      const v = tt[idx + 1]
      const f = metaFlag
      if (f === 1 || (f === 2 && v >= beta) || (f === 3 && v <= alpha)) {
        if (d !== SOLVED) horizon++
        return v
      }
    }
  }

  const horizon0 = horizon
  const alpha0 = alpha

  // Generate and score moves
  const mo = ply * 6
  let count = 0
  for (let i = 5; i >= 0; i--) {
    const p = mb + i
    const n = B[o + p]
    if (n === 0) continue
    let sc: number
    if (p === ttMv) sc = 1 << 30
    else if (n === 6 - i || n === 19 - i) sc = (1 << 28) + i * 16
    else {
      sc = 0
      if (i + n < 6 && B[o + p + n] === 0) {
        const g = B[o + 12 - (p + n)]
        if (g > 0) sc += (1 << 26) + g * 256
      }
      sc += i
    }
    moveBuf[mo + count] = p
    scoreBuf[mo + count] = sc
    count++
  }

  let best = -INF
  let bestMove = moveBuf[mo]
  const co = o + 14
  for (let k = 0; k < count; k++) {
    // Selection sort step
    let bi = k
    for (let j = k + 1; j < count; j++) if (scoreBuf[mo + j] > scoreBuf[mo + bi]) bi = j
    if (bi !== k) {
      const tm = moveBuf[mo + k]
      moveBuf[mo + k] = moveBuf[mo + bi]
      moveBuf[mo + bi] = tm
      const ts = scoreBuf[mo + k]
      scoreBuf[mo + k] = scoreBuf[mo + bi]
      scoreBuf[mo + bi] = ts
    }
    const p = moveBuf[mo + k]
    for (let c = 0; c < 14; c++) B[co + c] = B[o + c]
    const extra = sow(co, p, s)
    sideAt[ply + 1] = extra ? s : 1 - s
    let v: number
    if (k === 0) {
      v = extra ? negamax(ply + 1, depth, alpha, beta) : -negamax(ply + 1, depth - 1, -beta, -alpha)
    } else {
      v = extra
        ? negamax(ply + 1, depth, alpha, alpha + 1)
        : -negamax(ply + 1, depth - 1, -alpha - 1, -alpha)
      if (!stopped && v > alpha && v < beta) {
        // The child board at ply + 1 is untouched by its own search, so it can be searched again
        v = extra ? negamax(ply + 1, depth, alpha, beta) : -negamax(ply + 1, depth - 1, -beta, -alpha)
      }
    }
    if (stopped) return 0
    if (v > best) {
      best = v
      bestMove = p
      if (v > alpha) {
        alpha = v
        if (alpha >= beta) break
      }
    }
  }

  // Store
  const solved = horizon === horizon0
  const storeDepth = solved ? SOLVED : depth > 200 ? 200 : depth
  if (
    metaFlag === 0 ||
    tt[idx] !== hi ||
    meta >>> 16 !== generation ||
    storeDepth >= (meta & 255)
  ) {
    const flag = best >= beta ? 2 : best <= alpha0 ? 3 : 1
    tt[idx] = hi
    tt[idx + 1] = best
    tt[idx + 2] = storeDepth | (flag << 8) | ((bestMove + 1) << 10) | (generation << 16)
  }
  return best
}

// ---------------------------------------------------------------------------------------------
// Public API

function sideOf(player: Player): number {
  return player === 1 ? 0 : 1
}

/** Legal moves (pit indices in the rules module's numbering) for a player. */
export function engineLegalMoves(board: Board, player: Player): number[] {
  const base = player === 1 ? 0 : 7
  const out: number[] = []
  for (let i = 0; i < 6; i++) if (board.pits[base + i] > 0) out.push(base + i)
  return out
}

/** Applies a move with the engine's own sowing; returns the new pits and whether it was an extra turn. */
export function engineApplyMove(
  board: Board,
  pit: number,
  player: Player
): { pits: number[]; extraTurn: boolean } {
  const o = 14 * (MAX_PLY + 1)
  for (let c = 0; c < 14; c++) B[o + c] = board.pits[c]
  const extra = sow(o, pit, sideOf(player))
  return { pits: Array.from(B.subarray(o, o + 14)), extraTurn: extra === 1 }
}

/**
 * Searches for the best move for `player`. Throws when the player has no legal move.
 */
export function searchBestMove(board: Board, player: Player, options: SearchOptions = {}): SearchResult {
  const start = now()
  const timeMs = options.timeMs ?? 700
  const maxDepth = options.maxDepth ?? 99
  const margin = options.varietyMargin ?? 0
  const rng = options.rng ?? Math.random
  if (options.clearTT) clearTranspositionTable()
  generation = (generation + 1) & 255

  const s = sideOf(player)
  const mb = s === 0 ? 0 : 7
  const rootMoves: number[] = []
  for (let i = 5; i >= 0; i--) if (board.pits[mb + i] > 0) rootMoves.push(mb + i)
  if (rootMoves.length === 0) throw new Error('No valid moves available')

  nodes = 0
  stopped = false
  deadline = start + timeMs
  nodeLimit = options.maxNodes ?? Infinity

  const myStore = board.pits[mb + 6]
  const opStore = board.pits[(s === 0 ? 7 : 0) + 6]
  // Once the game is already decided, play for margin instead of stopping at "decided"
  decidedCutoff = myStore * 2 <= STONES && opStore * 2 <= STONES

  if (rootMoves.length === 1) {
    return { move: rootMoves[0], score: 0, depth: 0, nodes: 0, exact: false, timeMs: now() - start }
  }

  let r = iterate(board, s, rootMoves, maxDepth, margin, start, timeMs, options.onIteration)
  if (decidedCutoff && r.score <= -WIN) {
    // Proven lost: with every line a loss, play for the smallest loss instead so the opponent
    // still has to find the right moves. Entries for this scoring are kept apart in the table.
    decidedCutoff = false
    stopped = false
    const fight = iterate(board, s, rootMoves, maxDepth, margin, now(), deadline - now(), undefined)
    if (fight.depth > 0) r = fight
  }

  let move = r.move
  if (margin >= 0 && r.candidates.length > 1) {
    move = r.candidates[Math.floor(rng() * r.candidates.length) % r.candidates.length]
  }
  return { move, score: r.score, depth: r.depth, nodes, exact: r.exact, timeMs: now() - start }
}

interface IterationResult {
  move: number
  score: number
  depth: number
  exact: boolean
  candidates: number[]
}

/** Iterative deepening at the root; the answer is the last fully searched depth's. */
function iterate(
  board: Board,
  s: number,
  rootMoves: number[],
  maxDepth: number,
  margin: number,
  start: number,
  timeMs: number,
  onIteration: SearchOptions['onIteration']
): IterationResult {
  let bestMove = rootMoves[0]
  let bestScore = -INF
  let bestDepth = 0
  let exact = false
  let candidates: number[] = [bestMove]
  const rootScores = new Map<number, number>()

  for (let depth = 1; depth <= maxDepth; depth++) {
    checkTime = depth > 1
    horizon = 0
    let iterBest = -INF
    let iterMove = rootMoves[0]
    const scores: number[] = []
    let aborted = false
    for (let k = 0; k < rootMoves.length; k++) {
      const p = rootMoves[k]
      for (let c = 0; c < 14; c++) B[c] = board.pits[c]
      B.copyWithin(14, 0, 14)
      const extra = sow(14, p, s)
      sideAt[1] = extra ? s : 1 - s
      // Later moves get a window just below the best so near-equal moves get exact scores
      const lowEdge = k === 0 ? -INF : iterBest - (margin < 0 ? 0 : margin) - 1
      const a = margin < 0 && k > 0 ? iterBest : lowEdge
      // An extra turn keeps the full depth, as inside the tree. Later moves are first tested with
      // a null window and searched in full only when they reach it.
      let v: number
      if (k === 0) {
        v = extra ? negamax(1, depth, -INF, INF) : -negamax(1, depth - 1, -INF, INF)
      } else {
        v = extra ? negamax(1, depth, a, a + 1) : -negamax(1, depth - 1, -a - 1, -a)
        if (!stopped && v > a) {
          v = extra ? negamax(1, depth, a, INF) : -negamax(1, depth - 1, -INF, -a)
        }
      }
      if (stopped) {
        aborted = true
        break
      }
      scores.push(v)
      if (v > iterBest) {
        iterBest = v
        iterMove = p
      }
    }
    if (aborted) break
    onIteration?.(depth, iterBest, nodes, now() - start)
    bestMove = iterMove
    bestScore = iterBest
    bestDepth = depth
    const lowest = iterBest - (margin < 0 ? 0 : margin)
    candidates = rootMoves.filter((_, k) => scores[k] >= lowest)
    rootMoves.forEach((p, k) => rootScores.set(p, scores[k]))
    // Next iteration: best first, then by score
    rootMoves.sort((x, y) => (rootScores.get(y) ?? 0) - (rootScores.get(x) ?? 0))
    if (horizon === 0) {
      exact = true
      break
    }
    if (now() - start > timeMs * 0.55) break // the next iteration would not finish
  }

  return { move: bestMove, score: bestScore, depth: bestDepth, exact, candidates }
}
