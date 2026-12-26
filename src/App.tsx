import { useEffect, useMemo, useRef, useState } from 'react'
import { DeltaHud } from './components/DeltaHud'
import { MapView } from './components/MapView'
import { PlaybackBar } from './components/PlaybackBar'
import { SessionDrawer } from './components/SessionDrawer'
import { mockRoutes } from './data/mockRoutes'
import { calculateDelta, calculateTotalDistance } from './logic/ghostEngine'
import { startGpsRecording, type GpsRecorder } from './services/gpsRecorder'
import {
  deleteRecordedSession,
  downloadSessionJson,
  importSessionJson,
  listRecordedSessions,
  renameRecordedSession,
  saveRecordedSession,
} from './services/driveStorage'
import type { DriveSession, TrackPoint } from './types/drive'

export default function App() {
  const [recordedSessions, setRecordedSessions] = useState<DriveSession[]>([])
  const [currentRouteId, setCurrentRouteId] = useState(mockRoutes[0].id)
  const [ghostRouteId, setGhostRouteId] = useState(mockRoutes[1].id)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [speed, setSpeed] = useState<1 | 5 | 10 | 20>(1)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [recordedPoints, setRecordedPoints] = useState<TrackPoint[]>([])
  const [message, setMessage] = useState('')
  const animationFrame = useRef<number | null>(null)
  const previousTimestamp = useRef<number | null>(null)
  const recorder = useRef<GpsRecorder | null>(null)
  const recordingStartedAt = useRef(0)

  const sessions = useMemo(
    () => [...recordedSessions, ...mockRoutes],
    [recordedSessions],
  )

  useEffect(() => {
    void listRecordedSessions().then(setRecordedSessions)
  }, [])

  const selectedCurrentRoute =
    sessions.find((session) => session.id === currentRouteId) ?? mockRoutes[0]
  const ghostRoute =
    sessions.find((session) => session.id === ghostRouteId) ?? mockRoutes[1]

  // 記録中は記録中の軌跡を再生ルート（青）として並走表示する
  const liveRoute: DriveSession | null =
    isRecording && recordedPoints.length > 0
      ? {
          id: 'recording-live',
          name: '記録中',
          shortName: '記録中',
          source: 'recorded',
          createdAt: new Date(recordingStartedAt.current).toISOString(),
          totalDurationSec: Math.max(elapsedSeconds, 1),
          totalDistanceM: calculateTotalDistance(recordedPoints),
          points: recordedPoints,
        }
      : null
  const currentRoute = liveRoute ?? selectedCurrentRoute

  const deltaSeconds = calculateDelta(currentRoute, ghostRoute, elapsedSeconds)
  const endSeconds = Math.max(
    currentRoute.totalDurationSec,
    ghostRoute.totalDurationSec,
  )

  useEffect(() => {
    if (!isPlaying || isRecording) {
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
  }, [endSeconds, isPlaying, isRecording, speed])

  // 記録中の経過時間
  useEffect(() => {
    if (!isRecording) return
    const timer = window.setInterval(() => {
      setElapsedSeconds((Date.now() - recordingStartedAt.current) / 1000)
    }, 250)
    return () => window.clearInterval(timer)
  }, [isRecording])

  const reset = () => {
    setIsPlaying(false)
    setElapsedSeconds(0)
  }

  const togglePlayback = () => {
    if (!isPlaying && elapsedSeconds >= endSeconds) setElapsedSeconds(0)
    setIsPlaying((previous) => !previous)
  }

  const startRecording = () => {
    setIsPlaying(false)
    setElapsedSeconds(0)
    setRecordedPoints([])
    setMessage('GPS記録中です')
    recordingStartedAt.current = Date.now()
    setIsRecording(true)
    recorder.current = startGpsRecording({
      onPoint: (point) => setRecordedPoints((previous) => [...previous, point]),
      onError: (errorMessage) => setMessage(errorMessage),
    })
  }

  const stopRecording = async () => {
    recorder.current?.stop()
    recorder.current = null
    setIsRecording(false)

    if (recordedPoints.length < 2) {
      setMessage('記録点が少なすぎるため保存しませんでした')
      setElapsedSeconds(0)
      return
    }

    const now = new Date()
    const name = `実走行 ${now.toLocaleString('ja-JP')}`
    const session: DriveSession = {
      id: crypto.randomUUID(),
      name,
      shortName: name,
      source: 'recorded',
      createdAt: now.toISOString(),
      totalDurationSec: recordedPoints[recordedPoints.length - 1].elapsedSeconds,
      totalDistanceM: calculateTotalDistance(recordedPoints),
      points: recordedPoints,
    }
    await saveRecordedSession(session)
    setRecordedSessions(await listRecordedSessions())
    setCurrentRouteId(session.id)
    setElapsedSeconds(0)
    setMessage(`セッションを保存しました: ${name}`)
  }

  const handleDelete = async (session: DriveSession) => {
    await deleteRecordedSession(session.id)
    setRecordedSessions(await listRecordedSessions())
    if (currentRouteId === session.id) setCurrentRouteId(mockRoutes[0].id)
    if (ghostRouteId === session.id) setGhostRouteId(mockRoutes[1].id)
    setMessage(`削除しました: ${session.name}`)
  }

  const handleRename = async (session: DriveSession) => {
    const name = window.prompt('新しい名前', session.name)
    if (!name) return
    await renameRecordedSession(session.id, name)
    setRecordedSessions(await listRecordedSessions())
  }

  const handleImport = async (file: File) => {
    try {
      const session = await importSessionJson(file)
      setRecordedSessions(await listRecordedSessions())
      setMessage(`インポートしました: ${session.name}`)
    } catch {
      setMessage('JSONのインポートに失敗しました')
    }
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
      <div className="session-controls">
        {isRecording ? (
          <button type="button" className="record-button recording" onClick={() => void stopRecording()}>
            記録停止
          </button>
        ) : (
          <button type="button" className="record-button" onClick={startRecording}>
            記録開始
          </button>
        )}
        <button type="button" onClick={() => setDrawerOpen(true)}>
          セッション一覧
        </button>
        {message && (
          <span className="status-message" role="status">
            {message}
          </span>
        )}
      </div>
      <PlaybackBar
        isPlaying={isPlaying}
        speed={speed}
        routes={mockRoutes}
        ghostRoute={ghostRoute}
        onToggle={togglePlayback}
        onReset={reset}
        onSpeedChange={setSpeed}
        onGhostRouteChange={setGhostRouteId}
      />
      <SessionDrawer
        open={drawerOpen}
        sessions={sessions}
        currentRouteId={currentRouteId}
        ghostRouteId={ghostRouteId}
        onClose={() => setDrawerOpen(false)}
        onSelectCurrent={(id) => {
          setCurrentRouteId(id)
          setElapsedSeconds(0)
        }}
        onSelectGhost={(id) => {
          setGhostRouteId(id)
          setElapsedSeconds(0)
        }}
        onDelete={(session) => void handleDelete(session)}
        onRename={(session) => void handleRename(session)}
        onDownload={downloadSessionJson}
        onImport={(file) => void handleImport(file)}
      />
    </main>
  )
}
