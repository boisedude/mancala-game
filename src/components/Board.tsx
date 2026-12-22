// Mancala board: one carved hardwood plank, six hollowed pits a side and a store at each end.
// Wide screens lay it across; narrow phones stand it up (stores at top and bottom, your pits
// in the right-hand column), so sowing runs counter-clockwise either way.

import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Stones } from './Stones'
import { cn } from '@/lib/utils'
import type { Board as BoardType, Move, Player } from '@/types/mancala.types'
import { P1_STORE, P2_STORE, simulateMove } from '@/lib/mancalaRules'
import type { SowFrame } from '@/lib/sowing'
import { pitNumber } from '@/lib/pitNumber'

interface BoardProps {
  /** The real position, used for previews */
  board: BoardType
  /** The counts to draw (an animation frame while sowing); the board's own by default */
  pits?: number[]
  frame?: SowFrame | null
  currentPlayer: Player
  /** Pits the side to move may play right now; empty while the opponent moves */
  playable: number[]
  onPitClick: (pitIndex: number) => void
  lastMove?: Move | null
  /** Pit suggested by Hint, ringed until the board changes */
  hintPit?: number | null
  activePit?: number | null
  finished?: boolean
  winner?: Player | null
  youLabel?: string
  opponentLabel?: string
  /** Owner names for pit labels: "Your", "Bentley's" */
  youOwner?: string
  opponentOwner?: string
  /** Shown in the line under the board when no preview is showing */
  idleNote?: string
  /** A smaller board inside a dialog (the tutorial) */
  compact?: boolean
}

/** Grid places for both layouts. Across: stores left and right. Upright: stores top and bottom. */
function placement(pitIndex: number): CSSProperties {
  if (pitIndex === P1_STORE) return { '--h-area': '1 / 8 / 3 / 9', '--v-area': '1 / 1 / 2 / 3' } as CSSProperties
  if (pitIndex === P2_STORE) return { '--h-area': '1 / 1 / 3 / 2', '--v-area': '8 / 1 / 9 / 3' } as CSSProperties
  if (pitIndex < 7) {
    const col = pitIndex + 2
    const row = 7 - pitIndex
    return { '--h-area': `2 / ${col}`, '--v-area': `${row} / 2` } as CSSProperties
  }
  return { '--h-area': `1 / ${14 - pitIndex}`, '--v-area': `${pitIndex - 5} / 1` } as CSSProperties
}

export function Board({
  board,
  pits = board.pits,
  frame = null,
  currentPlayer,
  playable,
  onPitClick,
  lastMove = null,
  hintPit = null,
  activePit = null,
  finished = false,
  winner = null,
  youLabel = 'You',
  opponentLabel = 'Opponent',
  youOwner = 'Your',
  opponentOwner = "Opponent's",
  idleNote = '',
  compact = false,
}: BoardProps) {
  const [previewPit, setPreviewPit] = useState<number | null>(null)
  const pitRefs = useRef<Record<number, HTMLButtonElement | null>>({})
  // Arrow keys pick a pit; focus follows, so the preview and the screen reader follow too
  useEffect(() => {
    if (activePit !== null) pitRefs.current[activePit]?.focus()
  }, [activePit])
  const preview =
    previewPit !== null && playable.includes(previewPit)
      ? simulateMove(board, previewPit, currentPlayer)
      : null
  const previewFor = preview ? previewPit : null

  const storeOf = (player: Player) => (player === 1 ? P1_STORE : P2_STORE)
  let previewNote = ''
  if (preview && previewFor !== null) {
    const name = `Pit ${pitNumber(previewFor)}`
    const landsOnOwnSide = (preview.lastPit < 7) === (currentPlayer === 1)
    const otherOwner = currentPlayer === 1 ? opponentOwner : youOwner
    previewNote = preview.willCapture
      ? `${name}: captures ${preview.capturedStones}`
      : preview.extraTurn
        ? `${name}: last stone in your store, extra turn`
        : `${name}: last stone lands in ${landsOnOwnSide ? 'your' : otherOwner} pit ${pitNumber(preview.lastPit)}`
  }

  const gatherTarget = (pitIndex: number): Player => {
    if (frame?.gatherTo) return frame.gatherTo
    return pitIndex < 7 ? 1 : 2
  }

  const renderPit = (pitIndex: number) => {
    const side: Player = pitIndex < 7 ? 1 : 2
    const count = pits[pitIndex]
    const isPlayable = playable.includes(pitIndex)
    const receives = preview?.stoneCounts[pitIndex] ?? 0
    const isHint = hintPit === pitIndex
    const owner = side === 1 ? youOwner : opponentOwner
    const label = `${owner} pit ${pitNumber(pitIndex)}, ${count} ${count === 1 ? 'stone' : 'stones'}${
      isHint ? ', suggested by hint' : ''
    }`
    return (
      <button
        key={pitIndex}
        ref={element => {
          pitRefs.current[pitIndex] = element
        }}
        type="button"
        className="pit"
        data-side={side}
        data-playable={isPlayable || undefined}
        data-active={activePit === pitIndex || undefined}
        data-landing-preview={previewFor !== null && preview?.lastPit === pitIndex ? 'true' : undefined}
        style={placement(pitIndex)}
        // Not the disabled attribute: that would drop keyboard focus after every move
        aria-disabled={!isPlayable}
        tabIndex={isPlayable ? 0 : -1}
        aria-label={label}
        onClick={() => isPlayable && onPitClick(pitIndex)}
        onPointerEnter={event => event.pointerType === 'mouse' && setPreviewPit(pitIndex)}
        onPointerLeave={() => setPreviewPit(current => (current === pitIndex ? null : current))}
        onFocus={() => setPreviewPit(pitIndex)}
        onBlur={() => setPreviewPit(current => (current === pitIndex ? null : current))}
      >
        <span className={cn('hollow', isHint && 'arcade-hint')} data-gather-to={gatherTarget(pitIndex)}>
          <Stones
            count={count}
            seed={pitIndex + 1}
            perLayer={12}
            spreadX={29}
            spreadY={27}
            max={36}
            landing={frame?.landed === pitIndex ? frame.added : 0}
            lifting={frame?.from === pitIndex ? frame.lifted : 0}
            gathering={frame?.gathering.includes(pitIndex) ?? false}
          />
        </span>
        <span className="count" data-last={lastMove?.pitIndex === pitIndex || undefined}>
          {count}
          {receives > 0 && <span className="count-plus">+{receives}</span>}
        </span>
      </button>
    )
  }

  const renderStore = (player: Player) => {
    const index = storeOf(player)
    const count = pits[index]
    const label = player === 1 ? youLabel : opponentLabel
    const won = finished && winner === player
    const receives = preview?.stoneCounts[index] ?? 0
    return (
      <div
        key={index}
        className="store"
        data-side={player}
        data-won={won || undefined}
        data-landing-preview={previewFor !== null && preview?.lastPit === index ? 'true' : undefined}
        style={placement(index)}
        role="img"
        aria-label={`${label} store, ${count} ${count === 1 ? 'stone' : 'stones'}${won ? ', winner' : ''}`}
      >
        <span className="store-label">{label}</span>
        <span className="hollow">
          <Stones
            count={count}
            seed={index + 1}
            perLayer={16}
            spreadX={24}
            spreadY={32}
            max={60}
            landing={frame?.landed === index ? frame.added : 0}
          />
        </span>
        <span className="count">
          {count}
          {receives > 0 && <span className="count-plus">+{receives}</span>}
        </span>
      </div>
    )
  }

  const pitOrder = [0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12]

  return (
    <div className="mancala-wrap" data-compact={compact || undefined}>
      <div
        className="mancala-board"
        role="group"
        aria-label="Mancala board"
        data-turn={finished ? undefined : currentPlayer}
      >
        {renderStore(2)}
        {pitOrder.map(renderPit)}
        {renderStore(1)}
      </div>
      <p className="mancala-note" aria-hidden="true">
        {previewNote || idleNote}
      </p>
    </div>
  )
}
