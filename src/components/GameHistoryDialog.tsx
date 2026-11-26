// Game history: this game's running stats and every move so far

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { GameStatistics } from '@/components/GameStatistics'
import { MoveHistory } from '@/components/MoveHistory'
import type { GameState } from '@/types/mancala.types'

interface GameHistoryDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  gameState: GameState
  gameStartTime: number
  highestCaptureThisGame: number
  playerName: string
  opponentName: string
}

export function GameHistoryDialog({
  open,
  onOpenChange,
  gameState,
  gameStartTime,
  highestCaptureThisGame,
  playerName,
  opponentName,
}: GameHistoryDialogProps) {
  const started = gameState.moveHistory.length > 0
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl">Game history</DialogTitle>
          <DialogDescription>
            {started ? 'Every move in this game, oldest first.' : 'No moves yet. Play a pit to start.'}
          </DialogDescription>
        </DialogHeader>
        {started && (
          <>
            <GameStatistics
              gameState={gameState}
              gameStartTime={gameStartTime}
              highestCaptureThisGame={highestCaptureThisGame}
            />
            <MoveHistory gameState={gameState} playerName={playerName} opponentName={opponentName} />
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
