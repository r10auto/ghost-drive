import { useEffect, useRef, useState } from 'react'
import { DeltaHud } from './components/DeltaHud'
import { MapView } from './components/MapView'
import { PlaybackBar } from './components/PlaybackBar'
import { SessionDrawer } from './components/SessionDrawer'
import { mockRoutes } from './data/mockRoutes'
import { usePlayback } from './hooks/usePlayback'
import { useSessions } from './hooks/useSessions'
import { calculateTotalDistance } from './logic/geo'
import { calculateDelta } from './logic/ghostEngine'
import { startGpsRecording, type GpsRecorder } from './services/gpsRecorder'
import { downloadSessionJson } from './services/driveStorage'
import type { DriveSession, TrackPoint } from './types/drive'

export default function App() {
  const [message, setMessage] = useState('')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [recordedPoints, setRecordedPoints] = useState<TrackPoint[]>([])
  const recorder = useRef<GpsRecorder | null>(null)
  const recordingStartedAt = useRef(0)

  const {
    sessions,
    currentRoute: selectedCurrentRoute,
    ghostRoute,
    currentRouteId,
    ghostRouteId,
    setCurrentRouteId,
    setGhostRouteId,
    saveSession,
    handleDelete,
    handleRename,
    handleImport,
  } = useSessions(setMessage)

  // 記録中は記録中の軌跡を再生ルート（青）として並走表示する
  const liveRoute: DriveSession | null =
    isRecording && recordedPoints.length > 0
      ? {
          id: 'recording-live',
          name: '記録中',
          shortName: '記録中',
          source: 'recorded',
          createdAt: new Date(recordingStartedAt.current).toISOString(),
          totalDurationSec: Math.max(recordedPoints[recordedPoints.length - 1].elapsedSeconds, 1),
          totalDistanceM: calculateTotalDistance(recordedPoints),
          points: recordedPoints,
        }
      : null
  const currentRoute = liveRoute ?? selectedCurrentRoute
  const endSeconds = Math.max(currentRoute.totalDurationSec, ghostRoute.totalDurationSec)

  const playback = usePlayback(endSeconds, isRecording)
  const { elapsedSeconds, setElapsedSeconds } = playback
  const deltaSeconds = calculateDelta(currentRoute, ghostRoute, elapsedSeconds)

  // 記録中の経過時間
  useEffect(() => {
    if (!isRecording) return
    const timer = window.setInterval(() => {
      setElapsedSeconds((Date.now() - recordingStartedAt.current) / 1000)
    }, 250)
    return () => window.clearInterval(timer)
  }, [isRecording, setElapsedSeconds])

  const startRecording = () => {
    playback.setIsPlaying(false)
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
    await saveSession(session)
    setCurrentRouteId(session.id)
    setElapsedSeconds(0)
    setMessage(`セッションを保存しました: ${name}`)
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
        isPlaying={playback.isPlaying}
        speed={playback.speed}
        routes={mockRoutes}
        ghostRoute={ghostRoute}
        onToggle={playback.toggle}
        onReset={playback.reset}
        onSpeedChange={playback.setSpeed}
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
