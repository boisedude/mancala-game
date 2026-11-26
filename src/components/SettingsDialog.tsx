// Settings dialog for game preferences

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { AnimationSpeed, GameSettings } from '@/hooks/useGameSettings'

interface SettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  settings: GameSettings
  onUpdateSetting: <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => void
  onReset: () => void
}

export function SettingsDialog({
  open,
  onOpenChange,
  settings,
  onUpdateSetting,
  onReset,
}: SettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl">Settings</DialogTitle>
          <DialogDescription>
            Sowing speed and feedback
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Animation speed */}
          <div className="space-y-2">
            <label htmlFor="animation-speed" className="text-sm font-semibold">Sowing speed</label>
            <p className="text-xs text-muted-foreground">
              How quickly stones are sown, one pit at a time
            </p>
            <Select
              value={settings.animationSpeed}
              onValueChange={(value: AnimationSpeed) =>
                onUpdateSetting('animationSpeed', value)
              }
            >
              <SelectTrigger id="animation-speed" className="h-11 w-full" aria-label="Sowing speed">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="off">Off: counts change at once</SelectItem>
                <SelectItem value="fast">Fast</SelectItem>
                <SelectItem value="normal">Normal</SelectItem>
                <SelectItem value="slow">Slow</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-4 border-t pt-4">
            <h3 className="text-sm font-semibold">Feedback</h3>

            <label className="flex min-h-11 cursor-pointer items-center justify-between">
              <div className="space-y-0.5">
                <div className="text-sm font-medium" id="haptic-label">Haptic feedback</div>
                <div className="text-xs text-muted-foreground">
                  Vibrate on moves, on phones that support it
                </div>
              </div>
              <div className="relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-primary">
                <input
                  type="checkbox"
                  className="peer sr-only"
                  checked={settings.hapticFeedback}
                  onChange={e => onUpdateSetting('hapticFeedback', e.target.checked)}
                  aria-labelledby="haptic-label"
                  role="switch"
                  aria-checked={settings.hapticFeedback}
                />
                <div className="h-6 w-11 rounded-full bg-border peer-checked:bg-primary transition-colors" />
                <div className="absolute left-0.5 h-5 w-5 rounded-full bg-foreground shadow transition-transform peer-checked:translate-x-5" />
              </div>
            </label>
          </div>

          {/* Reset Button */}
          <div className="border-t pt-4">
            <Button onClick={onReset} variant="outline" className="h-11" type="button">
              Reset to defaults
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
