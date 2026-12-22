// Stats dialog: the running record as plain rows. Reset asks first.

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { LeaderboardEntry } from '@/types/mancala.types'

interface LeaderboardDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  stats: LeaderboardEntry
  onReset: () => void
  onShare: () => void
}

export function LeaderboardDialog({
  open,
  onOpenChange,
  stats,
  onReset,
  onShare,
}: LeaderboardDialogProps) {
  const winRate =
    stats.totalGamesPlayed > 0 ? ((stats.wins / stats.totalGamesPlayed) * 100).toFixed(1) : '0.0'

  const [confirmingReset, setConfirmingReset] = useState(false)

  const formatTime = (seconds: number) => {
    if (seconds === Infinity) return 'None yet'
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`
  }

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        setConfirmingReset(false)
        onOpenChange(next)
      }}
    >
      <DialogContent className="sm:max-w-md">
        {confirmingReset ? (
          <>
            <DialogHeader>
              <DialogTitle className="text-xl">Reset stats?</DialogTitle>
              <DialogDescription>
                Your wins, losses and records on this device are cleared for good.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" className="h-11" onClick={() => setConfirmingReset(false)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                className="h-11"
                onClick={() => {
                  onReset()
                  setConfirmingReset(false)
                }}
              >
                Reset stats
              </Button>
            </div>
          </>
        ) : (
        <>
        <DialogHeader>
          <DialogTitle className="text-xl">Your stats</DialogTitle>
          <DialogDescription>Your Mancala record on this device</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <StatRow label="Wins" value={stats.wins} />
            <StatRow label="Losses" value={stats.losses} />
            <StatRow label="Draws" value={stats.totalGamesPlayed - stats.wins - stats.losses} />
            <StatRow label="Win rate" value={`${winRate}%`} />
            <StatRow label="Games played" value={stats.totalGamesPlayed} />
            <StatRow label="Current streak" value={`${stats.winStreak} wins`} />
            <StatRow label="Highest capture" value={`${stats.highestCapture} stones`} />
            <StatRow label="Fastest win" value={formatTime(stats.fastestWin)} />
          </div>

          <div className="flex gap-2 pt-2">
            <Button onClick={onShare} variant="outline" className="h-11 flex-1">
              Share
            </Button>
            <Button
              onClick={() => setConfirmingReset(true)}
              variant="outline"
              className="h-11 flex-1 text-destructive hover:text-destructive"
            >
              Reset stats
            </Button>
          </div>
        </div>
        </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function StatRow({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm font-semibold tabular-nums">{value}</span>
    </div>
  )
}
