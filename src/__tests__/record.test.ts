import { renderHook, act } from '@testing-library/react'
import { useAchievements } from '@/hooks/useAchievements'
import { useLeaderboard } from '@/hooks/useLeaderboard'
import { useMancalaGame } from '@/hooks/useMancalaGame'

beforeEach(() => localStorage.clear())

describe('stats', () => {
  it('survive a reload before the first win', () => {
    const first = renderHook(() => useLeaderboard())
    act(() => first.result.current.recordGame('loss', 90, 5))
    first.unmount()
    const { stats } = renderHook(() => useLeaderboard()).result.current
    expect(stats).toMatchObject({ losses: 1, totalGamesPlayed: 1, highestCapture: 5, fastestWin: Infinity })
  })

  it('count a draw as neither a win nor a loss', () => {
    const { result } = renderHook(() => useLeaderboard())
    act(() => result.current.recordGame('draw', 90, 5))
    expect(result.current.stats).toMatchObject({ wins: 0, losses: 0, totalGamesPlayed: 1 })
  })
})

describe('achievements', () => {
  it('unlock Chain Master only for three extra turns in a row', () => {
    const { result } = renderHook(() => useAchievements())
    const unlocked = () => result.current.achievements.find(a => a.id === 'chain_master')?.unlockedAt
    act(() => result.current.trackMove(1, 0))
    act(() => result.current.trackMove(1, 0))
    act(() => result.current.trackMove(1, 0))
    expect(unlocked()).toBeNull()
    act(() => result.current.trackMove(3, 0))
    expect(unlocked()).not.toBeNull()
  })
})

describe('undo with two players', () => {
  it('lets the second player take back a move', () => {
    const { result } = renderHook(() => useMancalaGame(0))
    act(() => result.current.startGame('vsHuman'))
    act(() => result.current.makeMove(0))
    act(() => result.current.makeMove(8))
    expect(result.current.gameState.moveHistory).toHaveLength(2)
    act(() => result.current.undoMove())
    expect(result.current.gameState.moveHistory).toHaveLength(1)
    expect(result.current.gameState.currentPlayer).toBe(2)
  })
})
