// Unit tests for opponent move selection (engine internals are covered in engine.test.ts)

import { selectAIMove } from '@/lib/aiStrategies'
import { createInitialBoard, executeMove, getValidMoves, isGameOver } from '@/lib/mancalaRules'
import type { Board, Difficulty, Player } from '@/types/mancala.types'

describe('aiStrategies', () => {
  describe('Bella (easy)', () => {
    it('selects a valid move', () => {
      const board = createInitialBoard()
      expect(getValidMoves(board, 2)).toContain(selectAIMove(board, 2, 'easy'))
    })

    it('plays the only pit with stones', () => {
      const board = createInitialBoard()
      board.pits[7] = board.pits[8] = board.pits[9] = board.pits[10] = board.pits[11] = 0
      expect(selectAIMove(board, 2, 'easy')).toBe(12)
    })

    it('varies her moves', () => {
      const board = createInitialBoard()
      const moves = new Set<number>()
      for (let i = 0; i < 20; i++) moves.add(selectAIMove(board, 2, 'easy'))
      expect(moves.size).toBeGreaterThan(1)
    })
  })

  describe('Coop (medium)', () => {
    it('takes a large capture', () => {
      const board = createInitialBoard()
      // Pit 7 holds one stone and ends in empty pit 8, opposite pit 4 holds 15
      board.pits[7] = 1
      board.pits[8] = 0
      board.pits[4] = 15
      board.pits[9] = board.pits[10] = board.pits[11] = board.pits[12] = 1
      // He may take the free extra turn from pit 12 first; over his whole turn he takes the 16
      let current = board
      for (let n = 0; n < 6; n++) {
        const result = executeMove(current, selectAIMove(current, 2, 'medium'), 2)
        current = result.board
        if (!result.move.extraTurn) break
      }
      expect(current.pits[13] - board.pits[13]).toBeGreaterThanOrEqual(16)
    })
  })

  describe('Bentley (hard)', () => {
    it('plays the only legal move', () => {
      const board: Board = { pits: [0, 0, 0, 1, 0, 0, 22, 0, 0, 2, 0, 0, 0, 23] }
      expect(selectAIMove(board, 2, 'hard', { timeMs: 50 })).toBe(9)
    })
  })

  describe('every opponent', () => {
    it.each(['easy', 'medium', 'hard'] as Difficulty[])('%s returns legal moves for both players', difficulty => {
      const board = createInitialBoard()
      for (const player of [1, 2] as Player[]) {
        expect(getValidMoves(board, player)).toContain(
          selectAIMove(board, player, difficulty, { timeMs: 30 })
        )
      }
    })

    it('throws when there is no legal move', () => {
      const board: Board = { pits: [4, 4, 4, 4, 4, 4, 0, 0, 0, 0, 0, 0, 0, 24] }
      expect(() => selectAIMove(board, 2, 'easy')).toThrow('No valid moves available for AI')
    })

    it('completes a full game with stones conserved (Bella against Coop)', () => {
      let board = createInitialBoard()
      let player: Player = 1
      for (let n = 0; n < 200 && !isGameOver(board); n++) {
        const move = selectAIMove(board, player, player === 1 ? 'easy' : 'medium', { timeMs: 20 })
        const result = executeMove(board, move, player)
        board = result.board
        if (!result.move.extraTurn) player = player === 1 ? 2 : 1
      }
      expect(isGameOver(board)).toBe(true)
      expect(board.pits.reduce((a, b) => a + b, 0)).toBe(48)
    })
  })
})
