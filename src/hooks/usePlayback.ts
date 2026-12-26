import { useEffect, useRef, useState } from 'react'

export type PlaybackSpeed = 1 | 5 | 10 | 20

/**
 * 再生制御。endSeconds まで進んだら自動停止する。
 * disabled（記録中など）の間は再生しない。
 */
export function usePlayback(endSeconds: number, disabled: boolean) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [speed, setSpeed] = useState<PlaybackSpeed>(1)
  const animationFrame = useRef<number | null>(null)
  const previousTimestamp = useRef<number | null>(null)

  useEffect(() => {
    if (!isPlaying || disabled) {
      previousTimestamp.current = null
      if (animationFrame.current !== null) cancelAnimationFrame(animationFrame.current)
      return
    }
    const tick = (timestamp: number) => {
      if (previousTimestamp.current === null) previousTimestamp.current = timestamp
      const realDelta = (timestamp - previousTimestamp.current) / 1000
      previousTimestamp.current = timestamp
      setElapsedSeconds((previous) => {
        const next = previous + realDelta * speed
        if (next >= endSeconds) {
          setIsPlaying(false)
          return endSeconds
        }
        return next
      })
      animationFrame.current = requestAnimationFrame(tick)
    }
    animationFrame.current = requestAnimationFrame(tick)
    return () => {
      if (animationFrame.current !== null) cancelAnimationFrame(animationFrame.current)
    }
  }, [endSeconds, isPlaying, disabled, speed])

  const reset = () => {
    setIsPlaying(false)
    setElapsedSeconds(0)
  }

  const toggle = () => {
    if (!isPlaying && elapsedSeconds >= endSeconds) setElapsedSeconds(0)
    setIsPlaying((previous) => !previous)
  }

  return {
    elapsedSeconds,
    setElapsedSeconds,
    isPlaying,
    setIsPlaying,
    speed,
    setSpeed,
    reset,
    toggle,
  }
}
