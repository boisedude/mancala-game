// One row: New game (the only primary button), Undo, Hint, and a More menu with everything else

import { memo } from 'react'
import { Button } from '@/components/ui/button'
import { MoreMenu } from '@shared/MoreMenu'
import type { GameMode } from '@/types/mancala.types'

interface GameControlsProps {
  gameMode: GameMode
  opponentName: string
  onNewGame: () => void
  onUndo: () => void
  canUndo: boolean
  onHint: () => void
  canHint: boolean
  hintPending: boolean
  onShowHowToPlay: () => void
  onShowStats: () => void
  onShowAchievements: () => void
  onShowHistory: () => void
  onShowSettings: () => void
  onModeChange: (mode: GameMode) => void
}

export const GameControls = memo(function GameControls({
  gameMode,
  opponentName,
  onNewGame,
  onUndo,
  canUndo,
  onHint,
  canHint,
  hintPending,
  onShowHowToPlay,
  onShowStats,
  onShowAchievements,
  onShowHistory,
  onShowSettings,
  onModeChange,
}: GameControlsProps) {
  const vsCharacter = gameMode === 'vsAI'
  return (
    <div className="arcade-controls">
      <Button onClick={onNewGame} className="h-11 px-3.5 sm:px-5" title="New game (N)">
        New game
      </Button>

      <Button
        onClick={onUndo}
        variant="outline"
        disabled={!canUndo}
        className="h-11 px-3.5 sm:px-5"
        title="Undo your last move (U)"
      >
        Undo
      </Button>

      {vsCharacter && (
        <Button
          onClick={onHint}
          variant="outline"
          disabled={!canHint}
          className="h-11 px-3.5 sm:px-5"
          title="Show a suggested pit (H)"
          aria-busy={hintPending}
        >
          Hint
        </Button>
      )}

      <MoreMenu
        items={[
          { label: 'How to play', onSelect: onShowHowToPlay },
          { label: 'Stats', onSelect: onShowStats },
          { label: 'Achievements', onSelect: onShowAchievements },
          { label: 'Game history', onSelect: onShowHistory },
          { label: 'Settings', onSelect: onShowSettings },
          {
            label: vsCharacter ? 'Two players' : `Play ${opponentName}`,
            onSelect: () => onModeChange(vsCharacter ? 'vsHuman' : 'vsAI'),
            separated: true,
          },
        ]}
      />
    </div>
  )
})
