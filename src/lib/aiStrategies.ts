// Opponent move selection: Bella (easy), Coop (medium), Bentley (hard)

import type { Board, Player, Difficulty } from '@/types/mancala.types'
import { getValidMoves, executeMove, getPlayerStore } from './mancalaRules'
import { searchBestMove } from './engine'

// Bella's scoring weights (she plays one move ahead and often misses things)
const AI_CONSTANTS = {
  EASY_STONE_GAIN_WEIGHT: 2,
  EASY_EXTRA_TURN_BONUS: 10,
  EASY_CAPTURE_MULTIPLIER: 3,
  EASY_RANDOMNESS_FACTOR: 15,
  EASY_EXTRA_TURN_NOTICE_CHANCE: 0.3,
  EASY_CAPTURE_NOTICE_CHANCE: 0.3,
} as const

/** Bentley's thinking budget in the worker, and the hint budget. */
export const BENTLEY_TIME_MS = 700
export const HINT_TIME_MS = 400
/** Coop searches this many moves ahead and picks among moves within COOP_MARGIN centi-stones. */
export const COOP_DEPTH = 3
const COOP_MARGIN = 100

export interface AIMoveOptions {
  /** Override the search budget (the synchronous fallback uses a much smaller one). */
  timeMs?: number
  /** Node cap as well as the time budget (the main-thread fallback uses one). */
  maxNodes?: number
  /** A hint: Bentley's strength, no variety, so the same position gives the same hint. */
  hint?: boolean
}

/**
 * Selects a move for the given player at the given difficulty
 */
export function selectAIMove(
  board: Board,
  player: Player,
  difficulty: Difficulty,
  options: AIMoveOptions = {}
): number {
  const validMoves = getValidMoves(board, player)

  if (validMoves.length === 0) {
    throw new Error('No valid moves available for AI')
  }

  if (options.hint) {
    return searchBestMove(board, player, {
      timeMs: options.timeMs ?? HINT_TIME_MS,
      maxNodes: options.maxNodes,
      varietyMargin: -1,
    }).move
  }

  switch (difficulty) {
    case 'easy':
      return selectRandomMove(validMoves, board, player)
    case 'medium':
      return searchBestMove(board, player, {
        maxDepth: COOP_DEPTH,
        timeMs: options.timeMs ?? 300,
        maxNodes: options.maxNodes,
        varietyMargin: COOP_MARGIN,
        clearTT: true,
      }).move
    case 'hard':
      return searchBestMove(board, player, {
        timeMs: options.timeMs ?? BENTLEY_TIME_MS,
        maxNodes: options.maxNodes,
        varietyMargin: bentleyVariety(board),
      }).move
    default:
      return selectRandomMove(validMoves, board, player)
  }
}

/**
 * In the first few moves Bentley picks among moves within a fifth of a stone of the best, so
 * openings vary; after that only among moves the search scores exactly equal.
 */
function bentleyVariety(board: Board): number {
  const stored = board.pits[6] + board.pits[13]
  return stored <= 4 ? 20 : 0
}

/**
 * Easy AI: Simple strategy with some randomness
 * - Prefers moves that add stones to own store
 * - Sometimes misses captures (70% of the time)
 * - Doesn't plan ahead
 */
function selectRandomMove(validMoves: number[], board: Board, player: Player): number {
  const playerStore = getPlayerStore(player)
  const movesWithScores = validMoves.map(move => {
    const { board: newBoard, move: moveInfo } = executeMove(board, move, player)
    let score = 0

    // Slightly prefer moves that add to store
    const stoneGain = newBoard.pits[playerStore] - board.pits[playerStore]
    score += stoneGain * AI_CONSTANTS.EASY_STONE_GAIN_WEIGHT

    // Chance to notice and take extra turns
    if (moveInfo.extraTurn && Math.random() < AI_CONSTANTS.EASY_EXTRA_TURN_NOTICE_CHANCE) {
      score += AI_CONSTANTS.EASY_EXTRA_TURN_BONUS
    }

    // Chance to notice and take captures
    if (moveInfo.capturedStones && Math.random() < AI_CONSTANTS.EASY_CAPTURE_NOTICE_CHANCE) {
      score += moveInfo.capturedStones * AI_CONSTANTS.EASY_CAPTURE_MULTIPLIER
    }

    // Add significant randomness
    score += Math.random() * AI_CONSTANTS.EASY_RANDOMNESS_FACTOR

    return { move, score }
  })

  // Sort by score and pick from top 50%
  movesWithScores.sort((a, b) => b.score - a.score)
  const topHalf = movesWithScores.slice(0, Math.max(1, Math.ceil(movesWithScores.length / 2)))
  const selected = topHalf[Math.floor(Math.random() * topHalf.length)]

  return selected.move
}
