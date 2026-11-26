// Keyboard Shortcuts Dialog - Shows all available keyboard shortcuts

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { GameMode } from '@/types/mancala.types'

interface KeyboardShortcutsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  gameMode: GameMode
}

interface ShortcutGroup {
  title: string
  shortcuts: Array<{
    keys: string[]
    description: string
    condition?: string
  }>
}

export function KeyboardShortcutsDialog({
  open,
  onOpenChange,
  gameMode,
}: KeyboardShortcutsDialogProps) {
  const shortcutGroups: ShortcutGroup[] = [
    {
      title: 'Choosing a pit',
      shortcuts: [
        {
          keys: ['1', '2', '3', '4', '5', '6'],
          description: 'Your pits, in sowing order: 1 is where your stones start',
        },
        ...(gameMode === 'vsHuman'
          ? [
              {
                keys: ['7', '8', '9'],
                description: "Player 2's first three pits, in sowing order",
              },
            ]
          : []),
      ],
    },
    {
      title: 'Moving between pits',
      shortcuts: [
        {
          keys: ['←', '→', '↑', '↓'],
          description: 'Step through the pits you can play',
        },
        {
          keys: ['Enter', 'Space'],
          description: 'Play the selected pit',
        },
        {
          keys: ['Esc'],
          description: 'Clear pit selection',
        },
      ],
    },
    {
      title: 'Game',
      shortcuts: [
        {
          keys: ['U'],
          description: 'Undo your last move',
          condition: 'When available',
        },
        {
          keys: ['H'],
          description: 'Hint',
          condition: 'Against a character, on your turn',
        },
        {
          keys: ['N'],
          description: 'Start new game',
        },
        {
          keys: ['?', '/'],
          description: 'Show this help dialog',
        },
      ],
    },
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-xl">Keyboard shortcuts</DialogTitle>
          <DialogDescription>Faster play without the mouse</DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-1">
          {shortcutGroups.map((group, groupIndex) => (
            <div key={groupIndex} className="space-y-2">
              <h3 className="text-base font-semibold text-foreground">{group.title}</h3>
              <div className="space-y-2">
                {group.shortcuts.map((shortcut, shortcutIndex) => (
                  <div
                    key={shortcutIndex}
                    className="flex items-center justify-between gap-4 rounded-md border border-border p-2"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      {shortcut.keys.map((key, keyIndex) => (
                        <kbd
                          key={keyIndex}
                          className="inline-flex min-w-[2rem] items-center justify-center rounded-md border border-border bg-muted px-2 py-1 text-sm font-semibold text-foreground"
                        >
                          {key}
                        </kbd>
                      ))}
                    </div>
                    <div className="flex-1 text-right">
                      <p className="text-sm text-muted-foreground">{shortcut.description}</p>
                      {shortcut.condition && (
                        <p className="text-xs text-muted-foreground">{shortcut.condition}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div className="space-y-2">
            <h3 className="text-base font-semibold text-foreground">On the board</h3>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>A thin ivory rim marks the pit under the pointer or the keyboard selection.</li>
              <li>A dashed rim shows where that pit's last stone would land.</li>
              <li>A brass ring marks the pit Hint suggests.</li>
              <li>A brass dot beside a count marks the pit played last.</li>
            </ul>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
