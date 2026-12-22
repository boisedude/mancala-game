// Main Mancala game page

import { useState, useEffect, useRef } from 'react'
import { Board } from '@/components/Board'
import { pitNumber } from '@/lib/pitNumber'
import { GameControls } from '@/components/GameControls'
import { LeaderboardDialog } from '@/components/LeaderboardDialog'
import { AchievementsDialog } from '@/components/AchievementsDialog'
import { GameHistoryDialog } from '@/components/GameHistoryDialog'
import { VictoryDialog } from '@/components/VictoryDialog'
import { ContinueGameDialog } from '@/components/ContinueGameDialog'
import { Tutorial } from '@/components/Tutorial'
import { HowToPlayDialog } from '@/components/HowToPlayDialog'
import { KeyboardShortcutsDialog } from '@/components/KeyboardShortcutsDialog'
import { AriaAnnouncer } from '@/components/AriaAnnouncer'
import { SettingsDialog } from '@/components/SettingsDialog'
import { OpponentChip } from '@/components/OpponentChip'
import { ConfirmSwitchDialog } from '@/components/ConfirmSwitchDialog'
import { Button } from '@/components/ui/button'
import { useMancalaGame } from '@/hooks/useMancalaGame'
import { useLeaderboard } from '@/hooks/useLeaderboard'
import { useGameAudio } from '@/hooks/useGameAudio'
import { useGamePersistence } from '@/hooks/useGamePersistence'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { useKeyboardControls } from '@/hooks/useKeyboardControls'
import { useAchievements } from '@/hooks/useAchievements'
import { useGameSettings, ANIMATION_SPEED_MS } from '@/hooks/useGameSettings'
import { useHapticFeedback } from '@/hooks/useHapticFeedback'
import { useCharacterSelection, getCharacterIdFromUrl, getDifficultyFromUrl } from '@/hooks/useCharacterSelection'
import { AchievementToast } from '@/components/AchievementToast'
import { P1_STORE, P2_STORE } from '@/lib/mancalaRules'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import { requestHint } from '@/lib/aiClient'
import { UI_TIMING } from '@/lib/constants'
import type { Board as BoardState, Difficulty, GameMode, GameState, Move } from '@/types/mancala.types'
import { ArrowLeftIcon, VolumeIcon, VolumeOffIcon, HelpIcon } from '@shared/icons'
import type { SavedGame } from '@/hooks/useGamePersistence'

export default function MancalaGame() {
  const [initialDifficulty] = useState<Difficulty>(() => getDifficultyFromUrl() ?? 'medium')
  const { settings, updateSetting, resetSettings } = useGameSettings()
  const { vibrate } = useHapticFeedback(settings.hapticFeedback)
  const { isReducedMotion } = useReducedMotion()

  const {
    gameState,
    displayPits,
    sowFrame,
    isAIThinking,
    isAnimating,
    startGame,
    makeMove,
    undoMove,
    resetGame,
    getValidMovesForCurrentPlayer,
    restoreGameState,
  } = useMancalaGame(isReducedMotion ? 0 : ANIMATION_SPEED_MS[settings.animationSpeed], initialDifficulty)

  const { playerName, stats, recordGame, resetStats } = useLeaderboard()
  const { isMuted, toggleMute, playSound } = useGameAudio()
  const { saveGame, loadGame, clearSavedGame, abandonGame } = useGamePersistence()
  const { character } = useCharacterSelection(gameState.difficulty)
  const {
    recentlyUnlocked,
    trackMove,
    trackGameResult,
    achievements,
  } = useAchievements()

  const [showLeaderboard, setShowLeaderboard] = useState(false)
  const [showAchievements, setShowAchievements] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [showKeyboardHelp, setShowKeyboardHelp] = useState(false)
  const [victoryDismissed, setVictoryDismissed] = useState(false)
  const [showTutorial, setShowTutorial] = useState(false)
  const [showHowToPlay, setShowHowToPlay] = useState(false)
  const [welcomeOpen, setWelcomeOpen] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  // A saved game is offered once, on load. ?character= decides the opponent: a saved game
  // against someone else is not offered, so the opponent shown always matches the link.
  const [savedGameData, setSavedGameData] = useState<SavedGame | null>(() => {
    const saved = loadGame()
    if (!saved) return null
    const urlDifficulty = getDifficultyFromUrl()
    const matchesLink =
      saved.gameState.mode !== 'vsAI' ||
      urlDifficulty === null ||
      saved.gameState.difficulty === urlDifficulty
    return matchesLink ? saved : null
  })
  const [showContinueDialog, setShowContinueDialog] = useState(() => savedGameData !== null)
  const [gameStartTime, setGameStartTime] = useState<number>(() => Date.now())
  // Worst deficit this game, for the comeback achievement; read only when the game ends
  const maxDeficitRef = useRef(0)
  // Largest single capture by either side, read off the moves that stand (an undone move drops out)
  const highestCaptureThisGame = gameState.moveHistory.reduce(
    (best, move) => Math.max(best, move.capturedStones ?? 0),
    0
  )
  const lastMove = gameState.lastMove
  const gameDuration = lastMove ? Math.max(0, Math.floor((lastMove.timestamp - gameStartTime) / 1000)) : 0

  // First visit only: show the welcome dialog once. Never auto-open it when the
  // page was loaded with ?character= (the arcade sends players straight to a match).
  useEffect(() => {
    if (getCharacterIdFromUrl()) return
    let seen = false
    let completed = false
    try {
      seen = !!localStorage.getItem(STORAGE_KEYS.SEEN_WELCOME)
      completed = !!localStorage.getItem(STORAGE_KEYS.TUTORIAL_COMPLETED)
    } catch {
      return
    }
    if (seen || completed || showContinueDialog) return
    const timer = setTimeout(() => {
      setShowHowToPlay(true)
      setWelcomeOpen(true)
      try {
        localStorage.setItem(STORAGE_KEYS.SEEN_WELCOME, 'true')
      } catch {
        // storage unavailable
      }
    }, UI_TIMING.WELCOME_DIALOG_DELAY)
    return () => clearTimeout(timer)
  }, [showContinueDialog])

  // A fresh game (no moves yet) restarts the clock and the deficit tracking
  const beginGameTracking = () => {
    setGameStartTime(Date.now())
    maxDeficitRef.current = 0
  }

  // Track score deficit during gameplay
  useEffect(() => {
    if (gameState.status === 'playing') {
      const deficit = gameState.board.pits[P2_STORE] - gameState.board.pits[P1_STORE]
      maxDeficitRef.current = Math.max(maxDeficitRef.current, deficit)
    }
  }, [gameState.status, gameState.board.pits])

  // Sounds and achievement tracking for each move, once its stones have settled
  const handledMovesRef = useRef(new WeakSet<Move>())
  useEffect(() => {
    if (!lastMove || isAnimating || handledMovesRef.current.has(lastMove)) return
    handledMovesRef.current.add(lastMove)
    playSound(lastMove.capturedStones ? 'capture' : lastMove.extraTurn ? 'extraTurn' : 'drop')
    if (gameState.mode !== 'vsAI' || lastMove.player !== 1) return
    // Counted back through the moves that stand, so undoing and replaying a move adds nothing
    const lastOther = gameState.moveHistory.map(m => m.player === 1 && !!m.extraTurn).lastIndexOf(false)
    trackMove(gameState.moveHistory.length - 1 - lastOther, lastMove.capturedStones ?? 0)
  }, [lastMove, isAnimating, playSound, trackMove, gameState.mode, gameState.moveHistory])

  // Auto-save the game after every move. Undoing back to the start drops the save;
  // a save still waiting on the Continue question is left alone.
  const savedThisGameRef = useRef(false)
  useEffect(() => {
    if (gameState.status !== 'playing') return
    if (gameState.moveHistory.length > 0) {
      saveGame(gameState, gameStartTime, highestCaptureThisGame)
      savedThisGameRef.current = true
    } else if (savedThisGameRef.current) {
      clearSavedGame()
      savedThisGameRef.current = false
    }
  }, [gameState, gameStartTime, highestCaptureThisGame, saveGame, clearSavedGame])

  // Game over, once per game and after the last stones have landed: sound, stats, achievements
  const gameOverHandledRef = useRef(false)
  const finished = gameState.status === 'finished'
  useEffect(() => {
    if (!finished) {
      gameOverHandledRef.current = false
      return
    }
    if (isAnimating || gameOverHandledRef.current) return
    gameOverHandledRef.current = true
    const { winner } = gameState
    if (winner === 2 && gameState.mode === 'vsAI') {
      playSound('defeat')
      vibrate('error')
    } else if (winner !== null) {
      playSound('victory')
      vibrate('success')
    }
    // Stats and achievements are the player's record against the characters
    if (gameState.mode === 'vsAI') {
      const captures = gameState.moveHistory.filter(m => m.player === 1).map(m => m.capturedStones ?? 0)
      recordGame(winner === 1 ? 'win' : winner === 2 ? 'loss' : 'draw', gameDuration, Math.max(0, ...captures))
      trackGameResult({
        won: winner === 1,
        duration: gameDuration,
        opponentScore: gameState.board.pits[P2_STORE],
        maxDeficit: maxDeficitRef.current,
        stonesCaptured: captures.reduce((sum, n) => sum + n, 0),
      })
    }
    clearSavedGame()
  }, [
    finished,
    isAnimating,
    gameState,
    gameDuration,
    recordGame,
    trackGameResult,
    clearSavedGame,
    playSound,
    vibrate,
  ])

  // Hint: Bentley's choice for the human's move. It belongs to one board, so it clears itself
  // once that board is gone (the human moves, undoes, or starts a new game).
  const [hint, setHint] = useState<{ pit: number; board: BoardState } | null>(null)
  const [hintPending, setHintPending] = useState(false)
  const boardRef = useRef(gameState.board)
  useEffect(() => {
    boardRef.current = gameState.board
  }, [gameState.board])
  const hintPit =
    hint && hint.board === gameState.board && gameState.currentPlayer === 1 ? hint.pit : null
  const canHint =
    gameState.mode === 'vsAI' &&
    gameState.status === 'playing' &&
    gameState.currentPlayer === 1 &&
    !isAnimating &&
    !hintPending &&
    hintPit === null
  const handleHint = () => {
    if (!canHint) return
    const board = gameState.board
    setHintPending(true)
    requestHint(board, 1)
      .then(pit => {
        if (boardRef.current === board) setHint({ pit, board })
      })
      .catch(() => {})
      .finally(() => setHintPending(false))
  }

  const startFresh = (mode: GameMode, difficulty: Difficulty) => {
    setVictoryDismissed(false)
    setHint(null)
    clearSavedGame()
    beginGameTracking()
    startGame(mode, difficulty)
  }

  const handleNewGame = () => {
    setVictoryDismissed(false)
    setHint(null)
    clearSavedGame()
    beginGameTracking()
    resetGame()
  }

  // A change of opponent or mode always starts a fresh game. When a game is in
  // progress the player confirms first, so the opponent can never change under a
  // running game (which would let a Bentley result be claimed from a Bella game).
  type PendingSwitch = { mode: GameMode; difficulty: Difficulty; title: string }
  const [pendingSwitch, setPendingSwitch] = useState<PendingSwitch | null>(null)

  const requestSwitch = (mode: GameMode, difficulty: Difficulty, title: string) => {
    if (mode === gameState.mode && difficulty === gameState.difficulty) return
    const inProgress = gameState.status === 'playing' && gameState.moveHistory.length > 0
    if (inProgress) {
      setPendingSwitch({ mode, difficulty, title })
      return
    }
    startFresh(mode, difficulty)
  }

  // The N key: a stray press must not throw a game away
  const requestNewGame = () => {
    if (gameState.status === 'playing' && gameState.moveHistory.length > 0) {
      setPendingSwitch({ mode: gameState.mode, difficulty: gameState.difficulty, title: 'Start a new game?' })
    } else {
      handleNewGame()
    }
  }

  const handleDifficultyChange = (difficulty: Difficulty) => {
    const name = { easy: 'Bella', medium: 'Coop', hard: 'Bentley' }[difficulty]
    requestSwitch(gameState.mode, difficulty, `Play ${name} instead?`)
  }

  const handleModeChange = (mode: GameMode) => {
    requestSwitch(
      mode,
      gameState.difficulty,
      mode === 'vsHuman' ? 'Switch to two players?' : `Play ${character.name} instead?`
    )
  }

  const [showCopyNotification, setShowCopyNotification] = useState(false)

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setShowCopyNotification(true)
      setTimeout(() => setShowCopyNotification(false), UI_TIMING.COPY_NOTIFICATION_DURATION)
    })
  }

  const handleShare = () => {
    const message =
      gameState.status === 'finished'
        ? `I just ${gameState.winner === 1 ? 'won' : 'played'} Mancala! Score: ${gameState.board.pits[P1_STORE]}-${gameState.board.pits[P2_STORE]}`
        : `Check out my Mancala stats! ${stats.wins} wins, ${stats.totalGamesPlayed} games played`

    if (navigator.share) {
      navigator.share({ title: 'Mancala', text: message, url: window.location.href }).catch(() => {
        copyToClipboard(message)
      })
    } else {
      copyToClipboard(message)
    }
  }

  const handleTutorialComplete = () => {
    try {
      localStorage.setItem(STORAGE_KEYS.TUTORIAL_COMPLETED, 'true')
    } catch {
      // storage unavailable
    }
    setShowTutorial(false)
  }

  const handleContinueGame = () => {
    if (savedGameData) {
      const saved: GameState = savedGameData.gameState
      // Saves from before the board was playable on load can still say 'setup'
      restoreGameState(saved.status === 'setup' ? { ...saved, status: 'playing' } : saved)
      setGameStartTime(savedGameData.gameStartTime)
      maxDeficitRef.current = 0
      setShowContinueDialog(false)
      setSavedGameData(null)
    }
  }

  const handleAbandonGame = () => {
    abandonGame()
    setShowContinueDialog(false)
    setSavedGameData(null)
  }

  const isVsHuman = gameState.mode === 'vsHuman'
  const opponent = isVsHuman ? 'Player 2' : character.name
  const youName = isVsHuman ? 'Player 1' : 'You'
  const playing = gameState.status === 'playing'

  // The pits the side to move can play right now: none while stones are moving or the
  // character is choosing
  const validMoves = getValidMovesForCurrentPlayer()
  const playable = playing && !isAnimating && !isAIThinking ? validMoves : []

  const handleMakeMove = (pitIndex: number) => {
    if (!playable.includes(pitIndex)) return
    if (gameState.moveHistory.length === 0) beginGameTracking()
    vibrate('light')
    setHint(null)
    makeMove(pitIndex)
  }

  const canUndo = playing && gameState.undoState !== null && !isAnimating
  const handleUndo = () => {
    if (!canUndo) return
    setHint(null)
    undoMove()
  }

  // Keyboard controls
  const { activePit } = useKeyboardControls({
    onPitSelect: handleMakeMove,
    onUndo: handleUndo,
    onNewGame: requestNewGame,
    onShowHelp: () => setShowKeyboardHelp(true),
    onHint: gameState.mode === 'vsAI' ? handleHint : undefined,
    validMoves: playable,
    gameMode: gameState.mode,
    isAIThinking: isAIThinking || isAnimating,
    gameStatus: gameState.status,
  })

  const goesAgain = lastMove?.extraTurn === true && lastMove.player === gameState.currentPlayer
  let turnText: string
  let turnActive: 'you' | 'opponent' | 'over'
  if (finished) {
    turnText =
      gameState.winner === null ? 'Draw' : gameState.winner === 1 ? `${isVsHuman ? 'Player 1' : 'You'} won` : `${opponent} won`
    turnActive = 'over'
  } else if (gameState.currentPlayer === 1) {
    turnText = goesAgain ? 'Extra turn' : isVsHuman ? "Player 1's turn" : 'Your turn'
    turnActive = 'you'
  } else if (isVsHuman) {
    turnText = goesAgain ? 'Extra turn' : "Player 2's turn"
    turnActive = 'you'
  } else {
    turnText = goesAgain ? `Extra turn for ${opponent}` : `${opponent} is thinking`
    turnActive = 'opponent'
  }

  // What the screen reader hears: the last move and whose turn it is, or the result
  const nameOf = (player: 1 | 2) => (player === 1 ? playerName : opponent)
  let ariaMessage = ''
  let ariaPriority: 'polite' | 'assertive' = 'polite'
  if (finished) {
    const p1 = gameState.board.pits[P1_STORE]
    const p2 = gameState.board.pits[P2_STORE]
    ariaMessage =
      gameState.winner === null
        ? `Game over! It's a tie, ${p1} stones to ${p2}.`
        : `Game over! ${nameOf(gameState.winner)} wins with ${Math.max(p1, p2)} stones to ${Math.min(p1, p2)}.`
    ariaPriority = 'assertive'
  } else if (lastMove) {
    const mover = nameOf(lastMove.player)
    const captured = lastMove.capturedStones ?? 0
    ariaMessage = captured
      ? `${mover} captured ${captured} stone${captured !== 1 ? 's' : ''}.`
      : lastMove.extraTurn
        ? `${mover} gets an extra turn!`
        : `${mover} made a move.`
    ariaMessage += ` It's now ${nameOf(gameState.currentPlayer)}'s turn.`
  }

  const hintText = hintPit !== null ? `Hint: pit ${pitNumber(hintPit)}` : ''
  // Under the board, when nothing is previewed: the hint, or what the opponent just did
  let idleNote = hintText
  if (!idleNote && lastMove && lastMove.player === 2 && !isAnimating) {
    const captured = lastMove.capturedStones ?? 0
    idleNote = `${opponent} played pit ${pitNumber(lastMove.pitIndex)}${
      captured ? `, captured ${captured}` : lastMove.extraTurn ? ', extra turn' : ''
    }`
  }

  const showVictory = finished && !isAnimating && !victoryDismissed

  return (
    <div className="arcade-page">
      <a
        href="#game-board"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:text-foreground"
      >
        Skip to game board
      </a>

      <AriaAnnouncer message={ariaMessage} priority={ariaPriority} />

      <header className="arcade-topbar">
        <div className="flex flex-1 items-center">
          <a
            href="https://www.mcooper.com/arcade/"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon size={18} />
            Arcade
          </a>
        </div>
        <h1 className="arcade-display sr-only text-xl sm:not-sr-only">Mancala</h1>
        <div className="flex flex-1 items-center justify-end gap-1">
          {!isVsHuman && (
            <OpponentChip
              character={character}
              difficulty={gameState.difficulty}
              onDifficultyChange={handleDifficultyChange}
            />
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0"
            onClick={toggleMute}
            aria-label={isMuted ? 'Unmute sound effects' : 'Mute sound effects'}
          >
            {isMuted ? <VolumeOffIcon /> : <VolumeIcon />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0"
            onClick={() => setShowHowToPlay(true)}
            aria-label="How to play"
          >
            <HelpIcon />
          </Button>
        </div>
      </header>

      <main className="arcade-stage" data-shape="wide">
        <div className="arcade-score">
          <div>
            <strong>{displayPits[P1_STORE]}</strong>
            {youName}
          </div>
          <div className="arcade-turn" data-active={turnActive} role="status">
            {turnText}
          </div>
          <div className="arcade-player">
            {!isVsHuman && (
              <img className="arcade-avatar" data-character={character.id} src={character.avatar} alt="" />
            )}
            <div>
              <strong>{displayPits[P2_STORE]}</strong>
              {opponent}
            </div>
          </div>
        </div>

        <div id="game-board" className="contents">
          <Board
            board={gameState.board}
            pits={displayPits}
            frame={sowFrame}
            currentPlayer={gameState.currentPlayer}
            playable={playable}
            onPitClick={handleMakeMove}
            lastMove={lastMove}
            hintPit={hintPit}
            activePit={activePit}
            finished={finished}
            winner={gameState.winner}
            youLabel={youName}
            opponentLabel={opponent}
            youOwner={isVsHuman ? "Player 1's" : 'Your'}
            opponentOwner={`${opponent}'s`}
            idleNote={idleNote}
          />
        </div>
        <p className="sr-only" aria-live="polite">
          {hintText}
        </p>

        <GameControls
          gameMode={gameState.mode}
          opponentName={character.name}
          onNewGame={handleNewGame}
          onUndo={handleUndo}
          canUndo={canUndo}
          onHint={handleHint}
          canHint={canHint}
          hintPending={hintPending}
          onShowHowToPlay={() => setShowHowToPlay(true)}
          onShowStats={() => setShowLeaderboard(true)}
          onShowAchievements={() => setShowAchievements(true)}
          onShowHistory={() => setShowHistory(true)}
          onShowSettings={() => setShowSettings(true)}
          onModeChange={handleModeChange}
        />

        {showCopyNotification && (
          <div className="fixed bottom-4 right-4 z-50 rounded-lg border bg-card px-4 py-3 text-sm text-foreground shadow-lg">
            Copied to clipboard
          </div>
        )}
      </main>

      {showVictory && (
        <VictoryDialog
          open={showVictory}
          onOpenChange={open => !open && setVictoryDismissed(true)}
          winner={gameState.winner}
          playerScore={gameState.board.pits[P1_STORE]}
          aiScore={gameState.board.pits[P2_STORE]}
          playerName={playerName}
          moveCount={gameState.moveHistory.length}
          gameDuration={gameDuration}
          highestCapture={highestCaptureThisGame}
          onNewGame={handleNewGame}
          character={gameState.mode === 'vsAI' ? character : undefined}
        />
      )}

      <LeaderboardDialog
        open={showLeaderboard}
        onOpenChange={setShowLeaderboard}
        stats={stats}
        onReset={resetStats}
        onShare={handleShare}
      />

      <AchievementsDialog
        open={showAchievements}
        onOpenChange={setShowAchievements}
        achievements={achievements}
      />

      <GameHistoryDialog
        open={showHistory}
        onOpenChange={setShowHistory}
        gameState={gameState}
        gameStartTime={gameStartTime}
        highestCaptureThisGame={highestCaptureThisGame}
        playerName={youName}
        opponentName={opponent}
      />

      <Tutorial open={showTutorial} onOpenChange={setShowTutorial} onComplete={handleTutorialComplete} />

      <HowToPlayDialog
        open={showHowToPlay}
        onOpenChange={open => {
          setShowHowToPlay(open)
          if (!open) setWelcomeOpen(false)
        }}
        onStartTutorial={() => {
          setShowHowToPlay(false)
          setShowTutorial(true)
        }}
        onShowKeyboard={() => {
          setShowHowToPlay(false)
          setShowKeyboardHelp(true)
        }}
        onStartPlaying={welcomeOpen ? () => setShowHowToPlay(false) : undefined}
      />

      <KeyboardShortcutsDialog
        open={showKeyboardHelp}
        onOpenChange={setShowKeyboardHelp}
        gameMode={gameState.mode}
      />

      <ContinueGameDialog
        open={showContinueDialog}
        onOpenChange={setShowContinueDialog}
        savedGame={savedGameData}
        playerName={playerName}
        onContinue={handleContinueGame}
        onNewGame={handleAbandonGame}
      />

      <ConfirmSwitchDialog
        open={pendingSwitch !== null}
        title={pendingSwitch?.title ?? ''}
        onConfirm={() => {
          if (pendingSwitch) startFresh(pendingSwitch.mode, pendingSwitch.difficulty)
          setPendingSwitch(null)
        }}
        onCancel={() => setPendingSwitch(null)}
      />

      <SettingsDialog
        open={showSettings}
        onOpenChange={setShowSettings}
        settings={settings}
        onUpdateSetting={updateSetting}
        onReset={resetSettings}
      />

      <AchievementToast achievement={recentlyUnlocked} />
    </div>
  )
}
