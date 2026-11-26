// Achievements: every badge, unlocked ones first, locked ones with their progress

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { Achievement } from '@/types/mancala.types'

interface AchievementsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  achievements: Achievement[]
}

export function AchievementsDialog({ open, onOpenChange, achievements }: AchievementsDialogProps) {
  const unlocked = achievements.filter(a => a.unlockedAt !== null)
  const locked = achievements.filter(a => a.unlockedAt === null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl">Achievements</DialogTitle>
          <DialogDescription>
            {unlocked.length} of {achievements.length} unlocked on this device
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-3">
          {unlocked.map(a => (
            <li key={a.id} className="text-sm">
              <span className="font-medium">{a.name}</span>
              <span className="block text-xs text-muted-foreground">{a.description}</span>
            </li>
          ))}
          {locked.map(a => (
            <li key={a.id} className="text-sm text-muted-foreground">
              <span className="block">{a.name} (locked)</span>
              <span className="block text-xs">
                {a.description}
                {a.progress !== undefined && a.target ? ` (${a.progress}/${a.target})` : ''}
              </span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
