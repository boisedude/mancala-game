/**
 * AI worker: runs the opponent's search (and hints) off the main thread.
 * Receives { id, args: [board, player, difficulty, options] } and answers { id, move }.
 * The engine's transposition table lives in this worker and carries over between moves.
 */

import { selectAIMove } from '@/lib/aiStrategies'

type AIArgs = Parameters<typeof selectAIMove>

interface RequestMessage {
  id: number
  args: AIArgs
}

self.onmessage = (event: MessageEvent<RequestMessage>) => {
  const { id, args } = event.data
  try {
    const move = selectAIMove(...args)
    self.postMessage({ id, move })
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) })
  }
}
