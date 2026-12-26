import { useEffect, useMemo, useRef, useState } from 'react'
import { DeltaHud } from './components/DeltaHud'
import { MapView } from './components/MapView'
import { PlaybackBar } from './components/PlaybackBar'
import { mockRoutes } from './data/mockRoutes'
import { calculateDelta } from './logic/ghostEngine'
import type { DriveRoute } from './types/drive'

export default function App() {
  const currentRoute = mockRoutes[0]
  const [ghostRouteId, setGhostRouteId] = useState<DriveRoute['id']>(mockRoutes[1].id)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [speed, setSpeed] = useState<1 | 5 | 10 | 20>(1)
  const animationFrame = useRef<number | null>(null)
  const previousTimestamp = useRef<number | null>(null)

  const ghostRoute = useMemo(
    () => mockRoutes.find((route) => route.id === ghostRouteId) ?? mockRoutes[1],
    [ghostRouteId],
  )
  const deltaSeconds = calculateDelta(currentRoute, ghostRoute, elapsedSeconds)
  const endSeconds = Math.max(currentRoute.durationSeconds, ghostRoute.durationSeconds)

  useEffect(() => {
    if (!isPlaying) {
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
  }, [endSeconds, isPlaying, speed])

  const reset = () => {
    setIsPlaying(false)
    setElapsedSeconds(0)
  }

  const togglePlayback = () => {
    if (!isPlaying && elapsedSeconds >= endSeconds) setElapsedSeconds(0)
    setIsPlaying((previous) => !previous)
  }

  const changeGhostRoute = (routeId: DriveRoute['id']) => {
    setGhostRouteId(routeId)
  }

  return (
    <main className="app-shell">
      <MapView
        currentRoute={currentRoute}
        ghostRoute={ghostRoute}
        elapsedSeconds={elapsedSeconds}
      />
      <DeltaHud
        elapsedSeconds={elapsedSeconds}
        deltaSeconds={deltaSeconds}
        currentRoute={currentRoute}
        ghostRoute={ghostRoute}
      />
      <PlaybackBar
        isPlaying={isPlaying}
        speed={speed}
        routes={mockRoutes}
        ghostRoute={ghostRoute}
        onToggle={togglePlayback}
        onReset={reset}
        onSpeedChange={setSpeed}
        onGhostRouteChange={changeGhostRoute}
      />
    </main>
  )
}
