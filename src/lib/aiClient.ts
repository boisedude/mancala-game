/**
 * AI client: asks a web worker for the opponent's move (or a hint) so the search never
 * blocks the main thread. Falls back to a synchronous search with a much smaller budget
 * when workers are unavailable or fail.
 */

import { selectAIMove, type AIMoveOptions } from '@/lib/aiStrategies'
import { createAIWorker } from '@/lib/createAIWorker'
import type { Board, Difficulty, Player } from '@/types/mancala.types'

/** Budget for a search on the main thread, so the page stays responsive. */
const SYNC_TIME_MS = 150
/** Also cap the work, in case the clock is unreliable (it is frozen under fake timers). */
const SYNC_MAX_NODES = 400_000

type AIArgs = [Board, Player, Difficulty, AIMoveOptions]

interface Pending {
  args: AIArgs
  resolve: (move: number) => void
  reject: (error: unknown) => void
}

let worker: Worker | null = null
let workerBroken = false
let nextId = 1
const pending = new Map<number, Pending>()

function runSync({ args, resolve, reject }: Pending) {
  try {
    const [board, player, difficulty, options] = args
    const timeMs = Math.min(options.timeMs ?? SYNC_TIME_MS, SYNC_TIME_MS)
    resolve(selectAIMove(board, player, difficulty, { ...options, timeMs, maxNodes: SYNC_MAX_NODES }))
  } catch (error) {
    reject(error)
  }
}

/** Worker died: answer everything in flight synchronously and stop using it. */
function abandonWorker() {
  workerBroken = true
  worker?.terminate()
  worker = null
  const waiting = [...pending.values()]
  pending.clear()
  waiting.forEach(runSync)
}

function getWorker(): Worker | null {
  if (workerBroken || typeof Worker === 'undefined') return null
  if (worker) return worker
  try {
    const created = createAIWorker()
    created.onmessage = (event: MessageEvent<{ id: number; move?: number; error?: string }>) => {
      const entry = pending.get(event.data.id)
      if (!entry) return
      pending.delete(event.data.id)
      if (typeof event.data.move === 'number') entry.resolve(event.data.move)
      else entry.reject(new Error(event.data.error ?? 'AI worker failed'))
    }
    created.onerror = abandonWorker
    created.onmessageerror = abandonWorker
    worker = created
    return worker
  } catch {
    workerBroken = true
    return null
  }
}

export function requestAIMove(
  board: Board,
  player: Player,
  difficulty: Difficulty,
  options: AIMoveOptions = {}
): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    // Copy the board so later state changes cannot reach the search
    const entry: Pending = {
      args: [{ pits: [...board.pits] }, player, difficulty, options],
      resolve,
      reject,
    }
    const w = getWorker()
    if (!w) return runSync(entry)
    const id = nextId++
    pending.set(id, entry)
    try {
      w.postMessage({ id, args: entry.args })
    } catch {
      pending.delete(id)
      runSync(entry)
    }
  })
}

/** Bentley-strength suggestion for the human's move. */
export function requestHint(board: Board, player: Player): Promise<number> {
  return requestAIMove(board, player, 'hard', { hint: true })
}
