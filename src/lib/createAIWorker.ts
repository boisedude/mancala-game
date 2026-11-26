/**
 * Worker construction lives alone here so tests can mock it. Under jsdom there is no
 * Worker, and aiClient falls back to searching on the main thread.
 */
export function createAIWorker(): Worker {
  return new Worker(new URL('../workers/ai.worker.ts', import.meta.url), { type: 'module' })
}
