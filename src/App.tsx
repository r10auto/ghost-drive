import { useEffect, useRef, useState } from 'react'
import { DeltaHud } from './components/DeltaHud'
import { MapView } from './components/MapView'
import { PlaybackBar } from './components/PlaybackBar'
import { SessionDrawer } from './components/SessionDrawer'
import { DestinationPanel } from './components/DestinationPanel'
import { mockRoutes } from './data/mockRoutes'
import { usePlayback } from './hooks/usePlayback'
import { useSessions } from './hooks/useSessions'
import { useDestinations } from './hooks/useDestinations'
import { useCurrentLocation } from './hooks/useCurrentLocation'
import { calculateTotalDistance } from './logic/geo'
import { calculateDelta, getInterpolatedPosition } from './logic/ghostEngine'
import {
  ARRIVAL_RADIUS_M,
  calculateDeltaToDestination,
  distanceToDestination,
  ghostElapsedAtRemaining,
  isGhostCandidate,
} from './logic/destination'
import { startGpsRecording, type GpsRecorder } from './services/gpsRecorder'
import { downloadSessionJson } from './services/driveStorage'
import type { DriveSession, LatLng, TrackPoint } from './types/drive'

export default function App() {
  const [message, setMessage] = useState('')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [destinationPanelOpen, setDestinationPanelOpen] = useState(false)
  const [pickingDestination, setPickingDestination] = useState(false)
  const [pendingPoint, setPendingPoint] = useState<LatLng | null>(null)
  const arrivedRef = useRef(false)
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

  const { destinations, destination, selectedId, select, addDestination, removeDestination } =
    useDestinations()
  const currentLocation = useCurrentLocation()
  const playback = usePlayback(endSeconds, isRecording)
  const { elapsedSeconds, setElapsedSeconds } = playback
  const currentPosition = getInterpolatedPosition(currentRoute, elapsedSeconds)
  const deltaToDestination = destination
    ? calculateDeltaToDestination(currentPosition, ghostRoute, elapsedSeconds, destination)
    : null
  const deltaSeconds =
    deltaToDestination ?? calculateDelta(currentRoute, ghostRoute, elapsedSeconds)
  const ghostMismatch = !!destination && !isGhostCandidate(ghostRoute, destination)
  const remainingM = destination ? distanceToDestination(currentPosition, destination) : null

  // 記録中の経過時間
  useEffect(() => {
    if (!isRecording) return
    const timer = window.setInterval(() => {
      setElapsedSeconds((Date.now() - recordingStartedAt.current) / 1000)
    }, 250)
    return () => window.clearInterval(timer)
  }, [isRecording, setElapsedSeconds])

  // 到達判定: 一度目的地から離れた状態を経て、半径内に入ったら自動停止
  useEffect(() => {
    if (!isRecording || !destination || arrivedRef.current) return
    if (recordedPoints.length < 2) return
    const last = recordedPoints[recordedPoints.length - 1]
    const wasAway = recordedPoints.some(
      (point) => distanceToDestination(point, destination) > ARRIVAL_RADIUS_M * 2,
    )
    if (wasAway && distanceToDestination(last, destination) <= ARRIVAL_RADIUS_M) {
      arrivedRef.current = true
      void stopRecording(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRecording, destination, recordedPoints])

  const startRecording = () => {
    arrivedRef.current = false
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

  const stopRecording = async (arrived = false) => {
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
    if (arrived && destination) {
      const ghostArrival = ghostElapsedAtRemaining(ghostRoute, destination, ARRIVAL_RADIUS_M)
      const finalDelta =
        ghostArrival === null ? null : Math.round(ghostArrival - session.totalDurationSec)
      setMessage(
        finalDelta === null
          ? `目的地に到達しました。セッションを保存しました: ${name}`
          : `目的地に到達しました。最終タイム差は${finalDelta >= 0 ? '+' : ''}${finalDelta}秒です`,
      )
    } else {
      setMessage(`セッションを保存しました: ${name}`)
    }
  }

  return (
    <main className="app-shell">
      <MapView
        currentRoute={currentRoute}
        ghostRoute={ghostRoute}
        elapsedSeconds={elapsedSeconds}
        destination={destination}
        currentLocation={currentLocation.position}
        currentLocationAccuracyM={currentLocation.accuracyM}
        isRecording={isRecording}
        pickingDestination={pickingDestination}
        onMapClick={(point) => {
          setPendingPoint(point)
          setPickingDestination(false)
          setDestinationPanelOpen(true)
        }}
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
        <button
          type="button"
          onClick={() => {
            setPickingDestination(true)
            setMessage('地図をタップして目的地を指定してください')
          }}
        >
          目的地設定
        </button>
        <button type="button" onClick={() => setDestinationPanelOpen(true)}>
          目的地一覧
        </button>
        {currentLocation.status === 'loading' && (
          <span className="status-message" role="status">
            現在地を取得中…
          </span>
        )}
        {currentLocation.status === 'available' && !isRecording && (
          <span className="status-message" role="status">
            現在地を表示中
          </span>
        )}
        {currentLocation.status === 'unavailable' && (
          <span className="status-message warning-message" role="alert">
            現在地を取得できませんでした。位置情報の許可を確認してください
          </span>
        )}
        {currentRoute.source === 'mock' && (
          <span className="status-message sample-message">
            青いルートはサンプル（モック）です
          </span>
        )}
        {destination && (
          <span className="status-message">
            目的地: {destination.name}
            {remainingM !== null && `（残り${Math.round(remainingM)}m）`}
          </span>
        )}
        {ghostMismatch && (
          <span className="status-message warning-message" role="alert">
            選択中のゴーストは目的地が違うため、タイム差は参考値です
          </span>
        )}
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
        destination={destination}
      />
      <DestinationPanel
        open={destinationPanelOpen}
        destinations={destinations}
        selectedId={selectedId}
        pendingPoint={pendingPoint}
        onClose={() => setDestinationPanelOpen(false)}
        onSavePending={(name) => {
          if (!pendingPoint) return
          void addDestination(name, pendingPoint).then((created) => {
            setPendingPoint(null)
            setMessage(`目的地を設定しました: ${created.name}`)
          })
        }}
        onSelect={(id) => {
          select(id)
          setDestinationPanelOpen(false)
        }}
        onDelete={(target) => void removeDestination(target)}
      />
    </main>
  )
}
