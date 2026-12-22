// Game state for Mancala. A move changes the state in one go; the sowing animation then
// replays it frame by frame (see lib/sowing.ts), and input waits only while stones are moving.

import { useState, useCallback, useEffect, useRef } from 'react'
import type { GameState, Player, GameMode, Difficulty } from '@/types/mancala.types'
import {
  createInitialBoard,
  executeMove,
  isValidMove,
  isGameOver,
  finalizeGame,
  getValidMoves,
} from '@/lib/mancalaRules'
import { buildSowFrames, framesDuration } from '@/lib/sowing'
import type { SowFrame } from '@/lib/sowing'
import { requestAIMove } from '@/lib/aiClient'
import { nextStarter } from '@shared/savedGame'

/** The opponent's reply never lands sooner than this after the move it answers */
const MIN_REPLY_MS = 600
/** A breath between the last stone landing and the opponent's stones lifting */
const REPLY_PAUSE_MS = 150

function freshState(mode: GameMode, difficulty: Difficulty, starter: Player = 1): GameState {
  return {
    board: createInitialBoard(),
    currentPlayer: starter,
    // The board is playable straight away; the first pit played starts the game
    status: 'playing',
    winner: null,
    mode,
    difficulty,
    moveHistory: [],
    lastMove: null,
    undoState: null,
  }
}

export function useMancalaGame(stepMs: number = 125, initialDifficulty: Difficulty = 'medium') {
  const [gameState, setGameState] = useState<GameState>(() => freshState('vsAI', initialDifficulty))
  // The latest state, for event handlers and timers that must not act on a stale render
  const stateRef = useRef(gameState)
  const [sowing, setSowing] = useState<{ frames: SowFrame[]; index: number } | null>(null)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const sowingEndsAtRef = useRef(0)
  const sowingRef = useRef(false)

  const commit = useCallback((next: GameState) => {
    stateRef.current = next
    setGameState(next)
  }, [])

  const stopSowing = useCallback(() => {
    timersRef.current.forEach(clearTimeout)
    timersRef.current = []
    sowingEndsAtRef.current = 0
    sowingRef.current = false
    setSowing(null)
  }, [])

  /** Apply one move to the state, then replay it as an animation. */
  const applyMove = useCallback(
    (prev: GameState, pitIndex: number) => {
      const { board, move } = executeMove(prev.board, pitIndex, prev.currentPlayer)
      const moveHistory = [...prev.moveHistory, move]
      let next: GameState
      if (isGameOver(board)) {
        const { board: finalBoard, winner } = finalizeGame(board)
        next = { ...prev, board: finalBoard, status: 'finished', winner, moveHistory, lastMove: move, undoState: null }
      } else {
        const other: Player = prev.currentPlayer === 1 ? 2 : 1
        // Undo takes back the player's last move together with any replies to it.
        // With two players, either can take back the move just made.
        const undoState =
          prev.currentPlayer === 1 || prev.mode === 'vsHuman'
            ? {
                board: prev.board,
                currentPlayer: prev.currentPlayer,
                lastMove: prev.lastMove,
                moveCount: prev.moveHistory.length,
              }
            : prev.undoState
        next = {
          ...prev,
          board,
          currentPlayer: move.extraTurn ? prev.currentPlayer : other,
          moveHistory,
          lastMove: move,
          undoState,
        }
      }
      commit(next)

      stopSowing()
      const frames = buildSowFrames(prev.board, move, next.board, stepMs)
      if (frames.length === 0) return
      sowingRef.current = true
      setSowing({ frames, index: 0 })
      let at = 0
      frames.forEach((frame, i) => {
        at += frame.ms
        const last = i === frames.length - 1
        timersRef.current.push(
          setTimeout(() => {
            if (last) {
              sowingRef.current = false
              timersRef.current = []
            }
            setSowing(last ? null : { frames, index: i + 1 })
          }, at)
        )
      })
      sowingEndsAtRef.current = Date.now() + framesDuration(frames)
    },
    [commit, stopSowing, stepMs]
  )

  const isAnimating = sowing !== null

  /** Play a pit for the side to move. Ignored while stones are still moving. */
  const makeMove = useCallback(
    (pitIndex: number) => {
      if (sowingRef.current) return
      const prev = stateRef.current
      if (prev.status !== 'playing') return
      if (!isValidMove(prev.board, pitIndex, prev.currentPlayer)) return
      applyMove(prev, pitIndex)
    },
    [applyMove]
  )

  /** Take back the player's last move (and the opponent's replies to it). */
  const undoMove = useCallback(() => {
    if (sowingRef.current) return
    const prev = stateRef.current
    if (!prev.undoState || prev.status !== 'playing') return
    const { board, currentPlayer, lastMove, moveCount } = prev.undoState
    commit({
      ...prev,
      board,
      currentPlayer,
      lastMove,
      moveHistory: prev.moveHistory.slice(0, moveCount ?? prev.moveHistory.length - 1),
      undoState: null,
    })
  }, [commit])

  const startGame = useCallback(
    (mode: GameMode = 'vsAI', difficulty: Difficulty = 'medium') => {
      stopSowing()
      commit(freshState(mode, difficulty))
    },
    [commit, stopSowing]
  )

  // The opponent is thinking whenever it is their turn in a game against a character
  const isAIThinking =
    gameState.status === 'playing' && gameState.mode === 'vsAI' && gameState.currentPlayer === 2

  /**
   * The search starts as soon as it is the opponent's turn and runs while the player's stones
   * are still being sown. The reply lands when the search is done, the stones have settled,
   * and at least MIN_REPLY_MS has passed: whichever is latest. No delay is added on top.
   */
  useEffect(() => {
    if (!isAIThinking) return
    const board = gameState.board
    const startedAt = Date.now()
    let cancelled = false
    let timeout: ReturnType<typeof setTimeout> | undefined
    requestAIMove(board, 2, gameState.difficulty)
      // A failed search still has to move: the first legal pit stands in
      .catch(() => -1)
      .then(choice => {
        if (cancelled) return
        const landAt = Math.max(startedAt + MIN_REPLY_MS, sowingEndsAtRef.current + REPLY_PAUSE_MS)
        timeout = setTimeout(() => {
          const prev = stateRef.current
          if (cancelled || prev.board !== board || prev.currentPlayer !== 2) return
          const legal = getValidMoves(prev.board, 2)
          if (legal.length === 0) return
          applyMove(prev, legal.includes(choice) ? choice : legal[0])
        }, Math.max(0, landAt - Date.now()))
      })
    return () => {
      cancelled = true
      clearTimeout(timeout)
    }
  }, [isAIThinking, gameState.board, gameState.difficulty, applyMove])

  // Stop any pending frames on unmount
  useEffect(() => {
    const timers = timersRef
    return () => timers.current.forEach(clearTimeout)
  }, [])

  const resetGame = useCallback(() => {
    const last = stateRef.current
    stopSowing()
    commit(
      freshState(last.mode, last.difficulty, nextStarter({ ...last, mode: last.mode === 'vsAI' ? 'pvc' : 'pvp' }))
    )
  }, [commit, stopSowing])

  const setDifficulty = useCallback(
    (difficulty: Difficulty) => commit({ ...stateRef.current, difficulty }),
    [commit]
  )

  const setMode = useCallback((mode: GameMode) => commit({ ...stateRef.current, mode }), [commit])

  const getValidMovesForCurrentPlayer = useCallback(
    () => getValidMoves(gameState.board, gameState.currentPlayer),
    [gameState.board, gameState.currentPlayer]
  )

  const restoreGameState = useCallback(
    (savedState: GameState) => {
      stopSowing()
      commit(savedState)
    },
    [commit, stopSowing]
  )

  const frame = sowing ? sowing.frames[sowing.index] : null

  return {
    gameState,
    /** The counts to draw: the animation frame while sowing, the real board otherwise */
    displayPits: frame ? frame.pits : gameState.board.pits,
    sowFrame: frame,
    isAIThinking,
    isAnimating,
    startGame,
    makeMove,
    undoMove,
    resetGame,
    setDifficulty,
    setMode,
    getValidMovesForCurrentPlayer,
    restoreGameState,
  }
}
