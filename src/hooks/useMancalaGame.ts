// Custom hook for Mancala game state management

import { useState, useCallback, useEffect, useRef } from 'react'
import type { GameState, Player, GameMode, Difficulty, Move, Board } from '@/types/mancala.types'
import {
  createInitialBoard,
  executeMoveAnimated,
  isValidMove,
  isGameOver,
  finalizeGame,
  getValidMoves,
} from '@/lib/mancalaRules'
import { requestAIMove } from '@/lib/aiClient'

// Minimum thinking time before the opponent's reply lands (in milliseconds). The search runs
// in a worker at the same time; Bentley's takes about 700 ms, so his reply lands within ~1.2 s.
const AI_THINKING_TIME = {
  EASY_BASE: 400,
  EASY_VARIANCE: 200,
  MEDIUM_BASE: 600,
  MEDIUM_VARIANCE: 300,
  HARD_BASE: 850,
  HARD_VARIANCE: 300,
} as const

export function useMancalaGame(
  animationDelayMs: number = 150,
  initialDifficulty: Difficulty = 'medium'
) {
  const [gameState, setGameState] = useState<GameState>({
    board: createInitialBoard(),
    currentPlayer: 1,
    status: 'setup',
    winner: null,
    mode: 'vsAI',
    difficulty: initialDifficulty,
    moveHistory: [],
    lastMove: null,
    undoState: null,
  })

  const [isAIThinking, setIsAIThinking] = useState(false)
  const [isAnimating, setIsAnimating] = useState(false)
  // Track all animation timeouts for proper cleanup
  const animationTimeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const aiMoveScheduledRef = useRef(false)

  /**
   * Start a new game
   */
  const startGame = useCallback((mode: GameMode = 'vsAI', difficulty: Difficulty = 'medium') => {
    setGameState({
      board: createInitialBoard(),
      currentPlayer: 1,
      status: 'playing',
      winner: null,
      mode,
      difficulty,
      moveHistory: [],
      lastMove: null,
      undoState: null,
    })
  }, [])

  /**
   * Cancel any active animations
   */
  const cancelAnimations = useCallback(() => {
    animationTimeoutsRef.current.forEach(clearTimeout)
    animationTimeoutsRef.current = []
    setIsAnimating(false)
  }, [])

  /**
   * Animate through board state steps
   */
  const animateMove = useCallback(
    (
      steps: Board[],
      finalMove: Move,
      savedUndoState: { board: Board; currentPlayer: Player; lastMove: Move | null } | null
    ) => {
      if (steps.length === 0) return

      // Cancel any existing animations to prevent race conditions
      cancelAnimations()

      // If animation is off (0ms), apply final state immediately
      if (animationDelayMs === 0) {
        const finalBoard = steps[steps.length - 1]

        setGameState(prev => {
          // Check if game is over
          if (isGameOver(finalBoard)) {
            const { board: gameOverBoard, winner } = finalizeGame(finalBoard)
            return {
              ...prev,
              board: gameOverBoard,
              status: 'finished',
              winner,
              moveHistory: [...prev.moveHistory, finalMove],
              lastMove: finalMove,
              undoState: null,
            }
          }

          // Determine next player
          const nextPlayer: Player = finalMove.extraTurn
            ? prev.currentPlayer
            : prev.currentPlayer === 1
              ? 2
              : 1

          return {
            ...prev,
            board: finalBoard,
            currentPlayer: nextPlayer,
            moveHistory: [...prev.moveHistory, finalMove],
            lastMove: finalMove,
            undoState: savedUndoState,
          }
        })
        return
      }

      setIsAnimating(true)
      const stepRef = { current: 0 } // Use ref to avoid stale closure

      const animateNextStep = () => {
        if (stepRef.current < steps.length) {
          // Update board with current step
          setGameState(prev => ({
            ...prev,
            board: steps[stepRef.current],
          }))

          stepRef.current++
          const timeout = setTimeout(animateNextStep, animationDelayMs)
          animationTimeoutsRef.current.push(timeout)
        } else {
          // Animation complete - finalize the move
          try {
            setGameState(prev => {
              const finalBoard = steps[steps.length - 1]

              // Check if game is over
              if (isGameOver(finalBoard)) {
                const { board: gameOverBoard, winner } = finalizeGame(finalBoard)
                setIsAnimating(false)
                animationTimeoutsRef.current = []
                return {
                  ...prev,
                  board: gameOverBoard,
                  status: 'finished',
                  winner,
                  moveHistory: [...prev.moveHistory, finalMove],
                  lastMove: finalMove,
                  undoState: null, // Clear undo on game over
                }
              }

              // Determine next player (extra turn if last stone in own store)
              const nextPlayer: Player = finalMove.extraTurn
                ? prev.currentPlayer
                : prev.currentPlayer === 1
                  ? 2
                  : 1

              setIsAnimating(false)
              animationTimeoutsRef.current = []
              return {
                ...prev,
                board: finalBoard,
                currentPlayer: nextPlayer,
                moveHistory: [...prev.moveHistory, finalMove],
                lastMove: finalMove,
                undoState: savedUndoState,
              }
            })
          } catch {
            // Animation cleanup on error - reset state
            setIsAnimating(false)
            animationTimeoutsRef.current = []
          }
        }
      }

      animateNextStep()
    },
    [cancelAnimations, animationDelayMs]
  )

  /**
   * Make a move with animation
   */
  const makeMove = useCallback(
    (pitIndex: number) => {
      // Don't allow moves during animation
      if (isAnimating) return

      setGameState(prev => {
        // Validate move
        if (prev.status !== 'playing') return prev
        if (!isValidMove(prev.board, pitIndex, prev.currentPlayer)) return prev

        // Save undo state for player 1 moves only
        const newUndoState =
          prev.currentPlayer === 1
            ? {
                board: prev.board,
                currentPlayer: prev.currentPlayer,
                lastMove: prev.lastMove,
              }
            : null

        // Execute move with animation
        const { steps, finalMove } = executeMoveAnimated(prev.board, pitIndex, prev.currentPlayer)

        // Start animation
        animateMove(steps, finalMove, newUndoState)

        return prev
      })
    },
    [isAnimating, animateMove]
  )

  /**
   * Undo the last player move
   */
  const undoMove = useCallback(() => {
    // A move being sown cannot be taken back; the sowing would overwrite the restored board
    if (isAnimating) return
    setGameState(prev => {
      if (!prev.undoState) return prev
      if (prev.status !== 'playing') return prev
      if (prev.currentPlayer !== 2) return prev // Can only undo when it's AI's turn (after player moved)

      return {
        ...prev,
        board: prev.undoState.board,
        currentPlayer: prev.undoState.currentPlayer,
        lastMove: prev.undoState.lastMove,
        // Drop the undone move from the history so counts and the move list stay in step
        moveHistory: prev.moveHistory.slice(0, -1),
        undoState: null, // Clear undo state after using it
      }
    })
  }, [isAnimating])

  /**
   * Plays the opponent's chosen move with animation
   */
  const playAIMove = useCallback(
    (aiMove: number) => {
      setGameState(prev => {
        if (prev.status !== 'playing') return prev
        if (prev.mode !== 'vsAI') return prev
        if (prev.currentPlayer !== 2) return prev // AI is player 2

        const validMoves = getValidMoves(prev.board, 2)
        if (validMoves.length === 0) return prev
        const move = validMoves.includes(aiMove) ? aiMove : validMoves[0]

        // Execute move with animation
        const { steps, finalMove } = executeMoveAnimated(prev.board, move, 2)

        // Start animation
        animateMove(steps, finalMove, null)

        return prev
      })
    },
    [animateMove]
  )

  /**
   * Ask for the opponent's move when it is their turn. The search runs in a worker; the reply
   * lands after the larger of the search time and a minimum thinking time.
   */
  useEffect(() => {
    if (
      gameState.status === 'playing' &&
      gameState.mode === 'vsAI' &&
      gameState.currentPlayer === 2 &&
      !isAnimating &&
      !aiMoveScheduledRef.current // Prevent duplicate scheduling
    ) {
      aiMoveScheduledRef.current = true
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsAIThinking(true)

      // Variable thinking time based on difficulty
      const thinkingTime = {
        easy: AI_THINKING_TIME.EASY_BASE + Math.random() * AI_THINKING_TIME.EASY_VARIANCE,
        medium: AI_THINKING_TIME.MEDIUM_BASE + Math.random() * AI_THINKING_TIME.MEDIUM_VARIANCE,
        hard: AI_THINKING_TIME.HARD_BASE + Math.random() * AI_THINKING_TIME.HARD_VARIANCE,
      }[gameState.difficulty]

      let cancelled = false
      let timeout: ReturnType<typeof setTimeout> | undefined
      const startedAt = Date.now()
      const land = (move: number) => {
        if (cancelled) return
        const wait = Math.max(0, thinkingTime - (Date.now() - startedAt))
        timeout = setTimeout(() => {
          if (cancelled) return
          playAIMove(move)
          setIsAIThinking(false)
          aiMoveScheduledRef.current = false
        }, wait)
      }
      requestAIMove(gameState.board, 2, gameState.difficulty)
        .then(land)
        // A failed search still has to move: playAIMove substitutes the first legal pit
        .catch(() => land(-1))

      return () => {
        cancelled = true
        clearTimeout(timeout)
        setIsAIThinking(false)
        aiMoveScheduledRef.current = false
      }
    } else {
      // Ensure thinking state is false when not AI's turn
      setIsAIThinking(false)
      aiMoveScheduledRef.current = false
    }
  }, [
    gameState.status,
    gameState.mode,
    gameState.currentPlayer,
    gameState.difficulty,
    gameState.board,
    isAnimating,
    playAIMove,
  ])

  /**
   * Cleanup animation timeouts on unmount
   */
  useEffect(() => {
    return () => {
      animationTimeoutsRef.current.forEach(clearTimeout)
      animationTimeoutsRef.current = []
    }
  }, [])

  /**
   * Reset game
   */
  const resetGame = useCallback(() => {
    // Cancel any active animations before resetting
    cancelAnimations()
    startGame(gameState.mode, gameState.difficulty)
  }, [gameState.mode, gameState.difficulty, startGame, cancelAnimations])

  /**
   * Change difficulty
   */
  const setDifficulty = useCallback((difficulty: Difficulty) => {
    setGameState(prev => ({ ...prev, difficulty }))
  }, [])

  /**
   * Change game mode
   */
  const setMode = useCallback((mode: GameMode) => {
    setGameState(prev => ({ ...prev, mode }))
  }, [])

  /**
   * Get valid moves for current player
   */
  const getValidMovesForCurrentPlayer = useCallback(() => {
    return getValidMoves(gameState.board, gameState.currentPlayer)
  }, [gameState.board, gameState.currentPlayer])

  /**
   * Restore a saved game state
   */
  const restoreGameState = useCallback((savedState: GameState) => {
    setGameState(savedState)
  }, [])

  return {
    gameState,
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
