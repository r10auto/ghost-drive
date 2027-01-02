import { useEffect, useMemo, useRef, useState } from 'react'
import { DeltaHud } from './components/DeltaHud'
import { MapView } from './components/MapView'
import { PlaybackBar } from './components/PlaybackBar'
import { RecoveryBanner } from './components/RecoveryBanner'
import { SessionDrawer } from './components/SessionDrawer'
import { DestinationPanel } from './components/DestinationPanel'
import { SegmentPanel } from './components/SegmentPanel'
import { StatsPanel } from './components/StatsPanel'
import { BackupPanel } from './components/BackupPanel'
import { mockRoutes } from './data/mockRoutes'
import { usePlayback } from './hooks/usePlayback'
import { useRecording } from './hooks/useRecording'
import { useSessions } from './hooks/useSessions'
import { useDestinations } from './hooks/useDestinations'
import { useCurrentLocation } from './hooks/useCurrentLocation'
import { calculateTotalDistance } from './logic/geo'
import { calculateDelta, getHeadingAtElapsed, getInterpolatedPosition } from './logic/ghostEngine'
import {
  ARRIVAL_RADIUS_M,
  calculateDeltaToDestination,
  distanceToDestination,
  findBestGhostCandidate,
  ghostElapsedAtRemaining,
  isGhostCandidate,
} from './logic/destination'
import { downloadSessionJson } from './services/driveStorage'
import { estimateArrival } from './logic/arrivalEstimate'
import { calculateSegmentTimes } from './logic/segmentTimes'
import { findAutoGhostCandidates } from './logic/autoGhost'
import {
  createGhostWait,
  ghostElapsedWithSync,
  ghostWaitingOffset,
  shouldStartGhost,
  type GhostSyncState,
  type GhostWaitState,
} from './logic/ghostSync'
import { provisionalArrival } from './logic/provisionalArrival'
import { formatSignedDurationJa } from './logic/format'
import {
  initialDetourState,
  updateDetour,
  type DetourResult,
  type DetourState,
} from './logic/detourSegment'
import { nearestOnRoute } from './logic/autoGhost'
import { calculateDestinationStats } from './logic/destinationStats'
import {
  createBackup,
  downloadBackup,
  restoreBackup,
  type GhostDriveBackup,
  type RestoreMode,
} from './services/backup'
import type { DriveSession, LatLng } from './types/drive'

function formatDurationLabel(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const secs = Math.round(seconds % 60)
  return minutes > 0 ? `${minutes}分${secs}秒` : `${secs}秒`
}

export default function App() {
  const [message, setMessage] = useState('')
  const [ghostNotice, setGhostNotice] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [destinationPanelOpen, setDestinationPanelOpen] = useState(false)
  const [segmentPanelOpen, setSegmentPanelOpen] = useState(false)
  const [statsPanelOpen, setStatsPanelOpen] = useState(false)
  const [backupPanelOpen, setBackupPanelOpen] = useState(false)
  const [pickingDestination, setPickingDestination] = useState(false)
  const [orientation, setOrientation] = useState<'north' | 'heading'>('north')
  const [centerRequest, setCenterRequest] = useState(0)
  const [followLocation, setFollowLocation] = useState(false)
  const [pendingPoint, setPendingPoint] = useState<LatLng | null>(null)
  // ゴースト選択方式。デフォルトは自動（記録中に現在地から候補を選ぶ）
  const [ghostMode, setGhostMode] = useState<'auto' | 'manual'>('auto')
  // ゴースト同期状態（ゴーストIDごと）。記録開始でリセットする
  const [ghostSyncMap, setGhostSyncMap] = useState<Record<string, GhostSyncState>>({})
  // 開始待ちゴーストの待機状態（ゴーストIDごと。開始地点は候補時点で固定）
  const [ghostWaitMap, setGhostWaitMap] = useState<Record<string, GhostWaitState>>({})
  // 離脱→合流の区間結果（履歴）
  const [detourResults, setDetourResults] = useState<DetourResult[]>([])
  const detourTrackersRef = useRef<Map<string, DetourState>>(new Map())
  const lastDetourSampleRef = useRef(-1)
  const arrivedRef = useRef(false)
  const autoGhostForRef = useRef<string | null>(null)

  const {
    sessions,
    sessionsLoaded,
    currentRoute: selectedCurrentRoute,
    ghostRoute: manualGhostRoute,
    currentRouteId,
    ghostRouteId,
    setCurrentRouteId,
    setGhostRouteId,
    saveSession,
    refreshSessions,
    handleDelete,
    handleRename,
    handleImport,
    handleImportGpx,
  } = useSessions(setMessage)
  const { destinations, destination, selectedId, select, addDestination, removeDestination, reloadDestinations } =
    useDestinations()
  const recording = useRecording({
    destinationName: destination?.name ?? null,
    existingSessionNames: sessions.map((session) => session.name),
    saveSession,
    setMessage,
  })
  const { isRecording, recordedPoints } = recording

  // 記録中は記録中の軌跡を主役（青）として、ゴーストと並走表示する
  const liveRoute: DriveSession | null =
    isRecording && recordedPoints.length > 0
      ? {
          id: 'recording-live',
          name: '記録中',
          shortName: '記録中',
          source: 'recorded',
          createdAt: new Date(recording.startedAtMs).toISOString(),
          totalDurationSec: Math.max(recordedPoints[recordedPoints.length - 1].elapsedSeconds, 1),
          totalDistanceM: calculateTotalDistance(recordedPoints),
          points: recordedPoints,
        }
      : null
  const currentRoute = liveRoute ?? selectedCurrentRoute

  const currentLocation = useCurrentLocation()
  const playback = usePlayback(Math.max(currentRoute.totalDurationSec, manualGhostRoute.totalDurationSec), isRecording)
  const { elapsedSeconds, setElapsedSeconds } = playback
  // 自動ゴースト候補（記録中のみ）。実記録があればサンプルは候補に含めない
  const autoGhostPool = sessions.some((session) => session.source === 'recorded')
    ? sessions.filter((session) => session.source === 'recorded')
    : mockRoutes
  const livePosition =
    isRecording && recordedPoints.length > 0
      ? recordedPoints[recordedPoints.length - 1]
      : currentLocation.position
  const autoCandidates = useMemo(
    () =>
      isRecording && ghostMode === 'auto' && livePosition
        ? findAutoGhostCandidates(autoGhostPool, livePosition)
        : [],
    // livePosition は記録点・現在地の更新で変わる
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isRecording, ghostMode, sessions, recordedPoints, currentLocation.position],
  )
  const ghostRoute = autoCandidates[0]?.route ?? manualGhostRoute
  // 表示中ゴースト（自動候補、または手動選択の1件）の同期状態から経過時間を求める
  const displayedCandidates: {
    route: DriveSession
    candidate?: (typeof autoCandidates)[number]
  }[] =
    isRecording && ghostMode === 'auto' && autoCandidates.length > 0
      ? autoCandidates.map((candidate) => ({ route: candidate.route, candidate }))
      : isRecording
        ? [{ route: manualGhostRoute }]
        : []
  const ghostElapsedFor = (route: DriveSession, candidate?: (typeof autoCandidates)[number]) =>
    isRecording && livePosition
      ? ghostElapsedWithSync(
          ghostSyncMap[route.id],
          ghostWaitMap[route.id]?.offsetSec ??
            ghostWaitingOffset(route, livePosition, candidate),
          elapsedSeconds,
          route.totalDurationSec,
        )
      : elapsedSeconds
  const primaryGhostElapsed = ghostElapsedFor(ghostRoute, autoCandidates[0])
  const ghostWaiting = isRecording && !ghostSyncMap[ghostRoute.id]
  const waitingGhostCount = displayedCandidates.filter(
    (candidate) => !ghostSyncMap[candidate.route.id],
  ).length
  const extraGhosts = autoCandidates.slice(1).map((candidate) => ({
    route: candidate.route,
    elapsedSeconds: ghostElapsedFor(candidate.route, candidate),
  }))
  // 仮ゴール（ゴースト終点）への到着予測。平均速度が取れるまでは計測中
  const liveTraveledM = isRecording ? calculateTotalDistance(recordedPoints) : 0
  const liveAverageSpeedMps =
    isRecording && elapsedSeconds >= 5 && liveTraveledM >= 30
      ? liveTraveledM / elapsedSeconds
      : 0
  const provisionalArrivals =
    isRecording && livePosition
      ? displayedCandidates.map((candidate) =>
          provisionalArrival(candidate.route, livePosition, liveAverageSpeedMps),
        )
      : []
  const primaryProvisionalDiff = provisionalArrivals[0]?.diffSec ?? null
  const endSeconds = Math.max(currentRoute.totalDurationSec, ghostRoute.totalDurationSec)
  // ヘディングアップの基準方向。記録中は記録軌跡、それ以外は現在地の進行方向を優先する
  const mapHeadingDegrees =
    (isRecording
      ? (getHeadingAtElapsed(currentRoute, elapsedSeconds) ?? currentLocation.headingDegrees)
      : (currentLocation.headingDegrees ?? getHeadingAtElapsed(currentRoute, elapsedSeconds))) ?? 0
  const currentPosition = getInterpolatedPosition(currentRoute, elapsedSeconds)
  const deltaToDestination = destination
    ? calculateDeltaToDestination(currentPosition, ghostRoute, elapsedSeconds, destination)
    : null
  const deltaSeconds =
    deltaToDestination ??
    (isRecording && primaryProvisionalDiff !== null
      ? primaryProvisionalDiff
      : calculateDelta(currentRoute, ghostRoute, elapsedSeconds))
  const ghostMismatch = !!destination && !isGhostCandidate(ghostRoute, destination)
  const remainingM = destination ? distanceToDestination(currentPosition, destination) : null
  const arrivalEstimate = destination
    ? estimateArrival({
        currentRoute,
        ghostRoute,
        destination,
        elapsedSeconds,
        isRecording,
      })
    : undefined
  const segmentTimes = destination
    ? calculateSegmentTimes({
        currentRoute,
        ghostRoute,
        destination,
        elapsedSeconds,
        isRecording,
      })
    : []
  const destinationStatsList = destinations.map((item) =>
    calculateDestinationStats(item, sessions),
  )

  // 目的地選択時（起動時に選択済みの場合を含む）にベストゴーストを自動選択する。
  // 同じ目的地に対しては一度だけ行い、手動切替を上書きしない。
  useEffect(() => {
    if (!destination) {
      autoGhostForRef.current = null
      setGhostNotice('')
      return
    }
    if (!sessionsLoaded || autoGhostForRef.current === destination.id) return
    autoGhostForRef.current = destination.id
    const best = findBestGhostCandidate(sessions, destination, currentRouteId)
    if (best) {
      setGhostRouteId(best.id)
      setGhostNotice(
        `ベストゴーストを自動選択しました: ${best.name}（所要時間 ${formatDurationLabel(best.totalDurationSec)}）`,
      )
    } else {
      setGhostNotice('この目的地のゴースト候補（終点が500m以内のセッション）がまだありません')
    }
    // sessions / currentRouteId は自動選択時点の値を使えばよい（目的地ごとに一度だけ）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination, sessionsLoaded])

  // 記録中の経過時間
  useEffect(() => {
    if (!isRecording) return
    const timer = window.setInterval(() => {
      setElapsedSeconds((Date.now() - recording.startedAtMs) / 1000)
    }, 250)
    return () => window.clearInterval(timer)
  }, [isRecording, recording.startedAtMs, setElapsedSeconds])

  // ゴースト個別開始: 候補になったゴーストは開始地点で待機し、
  // 現在地が開始地点に近づくか、候補時点で開始地点まであった距離分を
  // 走ったら、そのゴーストだけ開始する（近づかない場合のフォールバック）。
  // 同期後に新たに候補へ入ったゴーストも同じ扱い（現在地対応地点が開始地点）。
  useEffect(() => {
    if (!isRecording || !livePosition) return
    const traveledM = calculateTotalDistance(recordedPoints)
    const displayedIds = new Set(displayedCandidates.map((candidate) => candidate.route.id))
    const nextWaitMap = { ...ghostWaitMap }
    let waitMapChanged = false
    // 表示されなくなった未開始ゴーストの待機状態は捨てる
    // （再び候補に入ったら、その時点の現在地で開始地点を決め直す）
    for (const id of Object.keys(nextWaitMap)) {
      if (!displayedIds.has(id)) {
        delete nextWaitMap[id]
        waitMapChanged = true
      }
    }
    const syncAdditions: Record<string, GhostSyncState> = {}
    for (const candidate of displayedCandidates) {
      const id = candidate.route.id
      if (ghostSyncMap[id]) continue
      if (!nextWaitMap[id]) {
        nextWaitMap[id] = createGhostWait(
          candidate.route,
          livePosition,
          candidate.candidate,
          traveledM,
        )
        waitMapChanged = true
        continue
      }
      if (shouldStartGhost(nextWaitMap[id], livePosition, traveledM)) {
        syncAdditions[id] = {
          offsetSec: nextWaitMap[id].offsetSec,
          startedAtElapsedSec:
            recordedPoints[recordedPoints.length - 1]?.elapsedSeconds ?? elapsedSeconds,
        }
        delete nextWaitMap[id]
        waitMapChanged = true
      }
    }
    if (waitMapChanged) setGhostWaitMap(nextWaitMap)
    if (Object.keys(syncAdditions).length > 0) {
      setGhostSyncMap((previous) => ({ ...previous, ...syncAdditions }))
    }
    // displayedCandidates / livePosition は記録点の更新で変わる
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRecording, recordedPoints, ghostMode, autoCandidates, ghostSyncMap, ghostWaitMap, currentLocation.position])

  // 離脱→合流の区間検出。記録中は自動候補（または手動ゴースト）、
  // 振り返り再生中は選択中ゴーストに対してサンプリングする
  useEffect(() => {
    const position = isRecording ? livePosition : currentPosition
    if (!position) return
    if (elapsedSeconds < lastDetourSampleRef.current) {
      // 巻き戻し・リセット時は検出状態を初期化する
      detourTrackersRef.current = new Map()
      lastDetourSampleRef.current = -1
    }
    if (elapsedSeconds - lastDetourSampleRef.current < 0.5) return
    lastDetourSampleRef.current = elapsedSeconds
    const targets = isRecording
      ? displayedCandidates.map((candidate) => candidate.route)
      : [ghostRoute]
    const newResults: DetourResult[] = []
    for (const route of targets) {
      const nearest = nearestOnRoute(route, position)
      const previous = detourTrackersRef.current.get(route.id) ?? initialDetourState
      const { state, result } = updateDetour(
        previous,
        {
          elapsedSec: elapsedSeconds,
          distanceToRouteM: nearest.distanceM,
          ghostElapsedSec: nearest.elapsedSeconds,
        },
        { id: route.id, name: route.shortName },
      )
      detourTrackersRef.current.set(route.id, state)
      if (result) newResults.push(result)
    }
    if (newResults.length > 0) {
      setDetourResults((previous) => [...previous, ...newResults])
    }
    // currentPosition / displayedCandidates は経過時間の更新で変わる
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elapsedSeconds, isRecording, ghostMode, autoCandidates])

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
    setGhostSyncMap({})
    setGhostWaitMap({})
    setDetourResults([])
    detourTrackersRef.current = new Map()
    lastDetourSampleRef.current = -1
    playback.setIsPlaying(false)
    setElapsedSeconds(0)
    recording.start()
  }

  const stopRecording = async (arrived = false) => {
    const result = await recording.stop()
    if (result === null) return
    setElapsedSeconds(0)
    if (result === 'too-few') {
      setMessage('記録点が少なすぎるため保存しませんでした')
      return
    }
    const session = result
    setCurrentRouteId(session.id)
    if (arrived && destination) {
      const ghostArrival = ghostElapsedAtRemaining(ghostRoute, destination, ARRIVAL_RADIUS_M)
      const finalDelta =
        ghostArrival === null ? null : Math.round(ghostArrival - session.totalDurationSec)
      setMessage(
        finalDelta === null
          ? `目的地に到達しました。セッションを保存しました: ${session.name}`
          : `目的地に到達しました。最終タイム差は${finalDelta >= 0 ? '+' : ''}${finalDelta}秒です`,
      )
    } else {
      setMessage(`セッションを保存しました: ${session.name}`)
    }
  }

  const recoverDraft = async () => {
    const session = await recording.recoverDraft()
    if (!session) return
    setCurrentRouteId(session.id)
    setElapsedSeconds(0)
    setMessage(`中断した記録を復旧しました: ${session.name}`)
  }

  const discardDraft = () => {
    recording.discardDraft()
    setMessage('中断した記録を破棄しました')
  }

  const exportBackup = () => {
    downloadBackup(
      createBackup({
        sessions,
        destinations,
        selection: {
          currentRouteId,
          ghostRouteId,
          selectedDestinationId: selectedId,
        },
      }),
    )
    setMessage('バックアップを書き出しました')
  }

  const handleRestoreBackup = async (backup: GhostDriveBackup, mode: RestoreMode) => {
    try {
      const result = await restoreBackup(backup, mode)
      await refreshSessions()
      await reloadDestinations()
      // 復元した選択状態をベストゴースト自動選択で上書きしない
      autoGhostForRef.current = result.selection.selectedDestinationId
      const knownIds = new Set([
        ...backup.sessions.map((session) => session.id),
        ...(mode === 'merge' ? sessions.map((session) => session.id) : []),
        ...mockRoutes.map((route) => route.id),
      ])
      if (result.selection.currentRouteId && knownIds.has(result.selection.currentRouteId)) {
        setCurrentRouteId(result.selection.currentRouteId)
      }
      if (result.selection.ghostRouteId && knownIds.has(result.selection.ghostRouteId)) {
        setGhostRouteId(result.selection.ghostRouteId)
      }
      setElapsedSeconds(0)
      setBackupPanelOpen(false)
      setMessage(
        `バックアップを復元しました（セッション${result.sessionCount}件・目的地${result.destinationCount}件）` +
          (result.restoredDraft
            ? '。中断記録の下書きも復元したため、次回起動時に復旧できます'
            : ''),
      )
    } catch {
      setMessage('バックアップの復元に失敗しました')
    }
  }

  // 手動開始: その時点で待機中の表示ゴーストを開始する。
  // あとから候補に入るゴーストは通常通り個別に待機→開始する
  const startGhostsManually = () => {
    if (!isRecording || !livePosition) return
    const traveledM = calculateTotalDistance(recordedPoints)
    const additions: Record<string, GhostSyncState> = {}
    for (const candidate of displayedCandidates) {
      const id = candidate.route.id
      if (ghostSyncMap[id]) continue
      const wait =
        ghostWaitMap[id] ??
        createGhostWait(candidate.route, livePosition, candidate.candidate, traveledM)
      additions[id] = {
        offsetSec: wait.offsetSec,
        startedAtElapsedSec:
          recordedPoints[recordedPoints.length - 1]?.elapsedSeconds ?? elapsedSeconds,
      }
    }
    if (Object.keys(additions).length > 0) {
      setGhostSyncMap((previous) => ({ ...previous, ...additions }))
      setGhostWaitMap((previous) => {
        const next = { ...previous }
        for (const id of Object.keys(additions)) delete next[id]
        return next
      })
    }
  }

  // 手動でゴーストを切り替えたら自動選択の表示は消す
  const selectGhostManually = (id: string) => {
    if (id === '__auto__') {
      setGhostMode('auto')
      setGhostNotice('')
      return
    }
    setGhostMode('manual')
    setGhostRouteId(id)
    setGhostNotice('')
  }

  return (
    <main className="app-shell">
      <MapView
        currentRoute={currentRoute}
        ghostRoute={ghostRoute}
        ghostElapsedSeconds={isRecording ? primaryGhostElapsed : undefined}
        extraGhosts={extraGhosts}
        elapsedSeconds={elapsedSeconds}
        destination={destination}
        currentLocation={currentLocation.position}
        currentLocationAccuracyM={currentLocation.accuracyM}
        currentLocationHeadingDegrees={currentLocation.headingDegrees}
        isRecording={isRecording}
        pickingDestination={pickingDestination}
        orientation={orientation}
        headingDegrees={mapHeadingDegrees}
        centerRequest={centerRequest}
        follow={followLocation}
        followPosition={
          isRecording && recordedPoints.length > 0
            ? recordedPoints[recordedPoints.length - 1]
            : currentLocation.position
        }
        onManualMove={() => setFollowLocation(false)}
        onMapClick={(point) => {
          setPendingPoint(point)
          setPickingDestination(false)
          setDestinationPanelOpen(true)
        }}
      />
      <div className="top-ui-region">
        <DeltaHud
          elapsedSeconds={elapsedSeconds}
          deltaSeconds={deltaSeconds}
          currentRoute={currentRoute}
          ghostRoute={ghostRoute}
          arrivalEstimate={arrivalEstimate}
          sample={currentRoute.source === 'mock'}
          isRecording={isRecording}
          autoGhosts={
            isRecording && ghostMode === 'auto'
              ? autoCandidates.map((candidate) => ({
                  id: candidate.route.id,
                  name: candidate.route.shortName,
                  waiting: !ghostSyncMap[candidate.route.id],
                }))
              : undefined
          }
          ghostElapsedSeconds={isRecording ? primaryGhostElapsed : undefined}
        >
          {isRecording && provisionalArrivals.length > 0 && (
            <div className="provisional-arrival-list" aria-label="仮ゴール到着予測">
              <span>仮ゴール到着予測（直線距離ベースの概算）</span>
              {provisionalArrivals.map((prediction, index) => (
                <span
                  key={prediction.route.id}
                  className={index === 0 ? 'provisional-best' : undefined}
                >
                  {prediction.route.shortName}：
                  {prediction.diffSec === null
                    ? '計測中'
                    : `ゴーストより${formatSignedDurationJa(prediction.diffSec)}${
                        prediction.diffSec >= 0 ? '早く' : '遅く'
                      }着く見込み`}
                  {!ghostSyncMap[prediction.route.id] && '（待機中）'}
                </span>
              ))}
            </div>
          )}
          {detourResults.length > 0 && (
            <div className="detour-result-list" aria-label="区間結果">
              <span>区間結果</span>
              {detourResults.map((result, index) => (
                <span key={`${result.ghostId}-${index}`}>
                  {result.ghostName}：迂回区間 ゴーストより
                  {formatSignedDurationJa(result.diffSec)}
                  {result.diffSec >= 0 ? '早かった' : '遅かった'}
                </span>
              ))}
            </div>
          )}
          {isRecording && (
            <div className="ghost-sync-status" role="status">
              {ghostWaiting
                ? 'ゴースト待機中（開始地点に近づくか、その距離を走ると開始します）'
                : waitingGhostCount > 0
                  ? `ゴースト同期中（待機中${waitingGhostCount}件）`
                  : 'ゴースト同期中'}
            </div>
          )}
        </DeltaHud>
        <button
          type="button"
          className="settings-button"
          aria-label="設定・メニューを開く"
          aria-expanded={settingsOpen}
          onClick={() => setSettingsOpen(true)}
        >
          ⚙
        </button>
        <div className="status-region" aria-live="polite">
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
          {destination && (
            <span className="status-message">
              目的地: {destination.name}
              {remainingM !== null && `（残り${Math.round(remainingM)}m）`}
            </span>
          )}
          {ghostNotice && (
            <span className="status-message ghost-notice" role="status">
              {ghostNotice}
            </span>
          )}
          {ghostMismatch && (
            <span className="status-message warning-message" role="alert">
              選択中のゴーストは目的地が違うため、タイム差は参考値です
            </span>
          )}
          {isRecording && (
            <span className="status-message recording-note">
              記録は自動保存されます。画面ロック・アプリ切替中はGPSが止まり、その区間は直線で補間されます
            </span>
          )}
          {message && (
            <span className="status-message" role="status">
              {message}
            </span>
          )}
        </div>
      </div>
      {recording.pendingDraft && !isRecording && (
        <RecoveryBanner
          draft={recording.pendingDraft}
          onRecover={() => void recoverDraft()}
          onDiscard={discardDraft}
        />
      )}
      <div className="map-action-rail" aria-label="地図操作">
        <button
          type="button"
          className={orientation === 'heading' ? 'map-action active-heading' : 'map-action'}
          aria-label={orientation === 'heading' ? 'ヘディングアップ' : 'ノースアップ'}
          aria-pressed={orientation === 'heading'}
          onClick={() => setOrientation((value) => (value === 'heading' ? 'north' : 'heading'))}
        >
          🧭
        </button>
        <button
          type="button"
          className="map-action"
          aria-label={followLocation ? '追従中' : '現在地へ'}
          onClick={() => {
            if (!currentLocation.position) {
              setMessage('現在地を取得できていないため、地図を現在地に移動できません')
              return
            }
            setCenterRequest((value) => value + 1)
            setFollowLocation(true)
          }}
        >
          🎯
        </button>
        {isRecording ? (
          <button
            type="button"
            className="map-action record-button recording"
            aria-label="記録停止"
            onClick={() => void stopRecording()}
          >
            ⏹
          </button>
        ) : (
          <button
            type="button"
            className="map-action record-button"
            aria-label="記録開始"
            onClick={startRecording}
          >
            ●
          </button>
        )}
      </div>
      {settingsOpen && (
        <div className="settings-backdrop" role="dialog" aria-label="設定メニュー">
          <div className="settings-sheet">
            <div className="settings-header">
              <h2>メニュー</h2>
              <button type="button" aria-label="設定メニューを閉じる" onClick={() => setSettingsOpen(false)}>✕</button>
            </div>
            <div className="settings-list">
              <button type="button" onClick={() => { setSettingsOpen(false); setDrawerOpen(true) }}>
                <span aria-hidden="true">≡</span><span>セッション一覧</span>
              </button>
              <button type="button" onClick={() => {
                setSettingsOpen(false)
                setOrientation('north')
                setPickingDestination(true)
                setMessage('地図をタップして目的地を指定してください')
              }}>
                <span aria-hidden="true">📍</span><span>目的地設定</span>
              </button>
              <button type="button" onClick={() => { setSettingsOpen(false); setDestinationPanelOpen(true) }}>
                <span aria-hidden="true">📋</span><span>目的地一覧</span>
              </button>
              <button type="button" onClick={() => { setSettingsOpen(false); setStatsPanelOpen(true) }}>
                <span aria-hidden="true">📊</span><span>統計</span>
              </button>
              <button type="button" onClick={() => { setSettingsOpen(false); setBackupPanelOpen(true) }}>
                <span aria-hidden="true">💾</span><span>バックアップ</span>
              </button>
              {destination && (
                <button type="button" onClick={() => { setSettingsOpen(false); setSegmentPanelOpen(true) }}>
                  <span aria-hidden="true">⏱</span><span>区間タイム</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      <PlaybackBar
        isPlaying={playback.isPlaying}
        speed={playback.speed}
        routes={
          // 実記録があればサンプルはゴースト候補から隠す（意味の分からない
          // サンプル名が実運用の選択肢に混ざらないようにする）
          sessions.some((session) => session.source === 'recorded')
            ? sessions.filter((session) => session.source === 'recorded')
            : mockRoutes
        }
        isRecording={isRecording}
        ghostMode={ghostMode}
        onManualGhostStart={startGhostsManually}
        ghostRoute={ghostRoute}
        onToggle={playback.toggle}
        onReset={playback.reset}
        onSpeedChange={playback.setSpeed}
        onGhostRouteChange={selectGhostManually}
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
          selectGhostManually(id)
          setElapsedSeconds(0)
        }}
        onDelete={(session) => void handleDelete(session)}
        onRename={(session) => void handleRename(session)}
        onDownload={downloadSessionJson}
        onImport={(file) => void handleImport(file)}
        onImportGpx={(file) => void handleImportGpx(file)}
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
      <SegmentPanel
        open={segmentPanelOpen}
        segments={segmentTimes}
        estimate={arrivalEstimate ?? null}
        isRecording={isRecording}
        onClose={() => setSegmentPanelOpen(false)}
      />
      <StatsPanel
        open={statsPanelOpen}
        statsList={destinationStatsList}
        onClose={() => setStatsPanelOpen(false)}
      />
      <BackupPanel
        open={backupPanelOpen}
        sessionCount={sessions.filter((session) => session.source === 'recorded').length}
        destinationCount={destinations.length}
        isRecording={isRecording}
        onClose={() => setBackupPanelOpen(false)}
        onExport={exportBackup}
        onRestore={(backup, mode) => void handleRestoreBackup(backup, mode)}
      />
    </main>
  )
}
