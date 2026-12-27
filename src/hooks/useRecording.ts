import { useEffect, useRef, useState } from 'react'
import { calculateTotalDistance } from '../logic/geo'
import { generateSessionName } from '../logic/sessionName'
import { startGpsRecording, type GpsRecorder } from '../services/gpsRecorder'
import {
  clearRecordingDraft,
  loadRecordingDraft,
  saveRecordingDraft,
  type RecordingDraft,
} from '../services/recordingDraft'
import type { DriveSession, TrackPoint } from '../types/drive'

export interface UseRecordingOptions {
  /** 選択中の目的地名（自動名・下書き用。記録開始時点の値を固定する） */
  destinationName: string | null
  existingSessionNames: readonly string[]
  saveSession: (session: DriveSession) => Promise<void>
  setMessage: (message: string) => void
}

interface RecordingMeta {
  id: string
  startedAtMs: number
  destinationName?: string
}

/**
 * GPS記録の状態管理。
 *
 * - 記録中はポイント追加ごとに下書きを自動保存し、リロード・画面ロック・
 *   アプリ終了で中断しても、次回起動時に復旧/破棄を選べる。
 * - バックグラウンド遷移時（visibilitychange / pagehide）にも即時保存する。
 *   ただし画面ロック・アプリ切替中はブラウザGPS自体が止まるため、
 *   その区間の軌跡は記録できず、再開後は直線補間になる。
 * - 保存時のセッション名は目的地名＋開始日時から自動生成する（初期値）。
 */
export function useRecording(options: UseRecordingOptions) {
  const [isRecording, setIsRecording] = useState(false)
  const [recordedPoints, setRecordedPoints] = useState<TrackPoint[]>([])
  const [startedAtMs, setStartedAtMs] = useState(0)
  const [pendingDraft, setPendingDraft] = useState<RecordingDraft | null>(null)

  const optionsRef = useRef(options)
  optionsRef.current = options
  const recorderRef = useRef<GpsRecorder | null>(null)
  const metaRef = useRef<RecordingMeta | null>(null)
  const pointsRef = useRef<TrackPoint[]>([])

  const persistDraft = () => {
    const meta = metaRef.current
    if (!meta || pointsRef.current.length === 0) return
    saveRecordingDraft({
      id: meta.id,
      startedAt: new Date(meta.startedAtMs).toISOString(),
      destinationName: meta.destinationName,
      points: pointsRef.current,
      updatedAt: new Date().toISOString(),
    })
  }

  // 起動時: 中断した記録の下書きがあれば復旧候補として出す
  useEffect(() => {
    const draft = loadRecordingDraft()
    if (draft) setPendingDraft(draft)
    else clearRecordingDraft()
  }, [])

  // バックグラウンド遷移時に即時保存（画面ロック・アプリ切替対策）
  useEffect(() => {
    const saveIfHidden = () => {
      if (document.visibilityState === 'hidden') persistDraft()
    }
    document.addEventListener('visibilitychange', saveIfHidden)
    window.addEventListener('pagehide', persistDraft)
    return () => {
      document.removeEventListener('visibilitychange', saveIfHidden)
      window.removeEventListener('pagehide', persistDraft)
    }
    // persistDraft は ref のみ参照するため初回登録でよい
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const start = () => {
    if (metaRef.current) return
    const current = optionsRef.current
    // 新しい記録を始めたら復旧候補の表示は閉じる。
    // 下書き自体は最初のポイントが記録されるまで残るため、
    // ポイント取得前に中断した場合は前回の下書きが再度提示される。
    setPendingDraft(null)
    const meta: RecordingMeta = {
      id: crypto.randomUUID(),
      startedAtMs: Date.now(),
      destinationName: current.destinationName ?? undefined,
    }
    metaRef.current = meta
    pointsRef.current = []
    setRecordedPoints([])
    setStartedAtMs(meta.startedAtMs)
    current.setMessage('GPS記録中です')
    setIsRecording(true)
    recorderRef.current = startGpsRecording({
      onPoint: (point) => {
        pointsRef.current = [...pointsRef.current, point]
        setRecordedPoints(pointsRef.current)
        persistDraft()
      },
      onError: (errorMessage) => optionsRef.current.setMessage(errorMessage),
    })
  }

  /**
   * 記録を停止して保存する。
   * 保存できたらセッション、点が少なすぎたら 'too-few'、
   * 記録中でなければ null を返す。
   */
  const stop = async (): Promise<DriveSession | 'too-few' | null> => {
    const meta = metaRef.current
    if (!meta) return null
    metaRef.current = null
    recorderRef.current?.stop()
    recorderRef.current = null
    setIsRecording(false)

    const points = pointsRef.current
    if (points.length < 2) {
      clearRecordingDraft()
      return 'too-few'
    }

    const startedAt = new Date(meta.startedAtMs)
    const name = generateSessionName({
      startedAt,
      destinationName: meta.destinationName,
      existingNames: optionsRef.current.existingSessionNames,
    })
    const session: DriveSession = {
      id: meta.id,
      name,
      shortName: name,
      source: 'recorded',
      createdAt: startedAt.toISOString(),
      destinationName: meta.destinationName,
      totalDurationSec: points[points.length - 1].elapsedSeconds,
      totalDistanceM: calculateTotalDistance(points),
      points,
    }
    await optionsRef.current.saveSession(session)
    clearRecordingDraft()
    return session
  }

  /** 中断した記録をセッションとして保存する */
  const recoverDraft = async (): Promise<DriveSession | null> => {
    const draft = pendingDraft
    if (!draft) return null
    const name = generateSessionName({
      startedAt: new Date(draft.startedAt),
      destinationName: draft.destinationName,
      existingNames: optionsRef.current.existingSessionNames,
    })
    const session: DriveSession = {
      id: draft.id,
      name,
      shortName: name,
      description: '中断した記録から復旧',
      source: 'recorded',
      createdAt: draft.startedAt,
      destinationName: draft.destinationName,
      totalDurationSec: draft.points[draft.points.length - 1].elapsedSeconds,
      totalDistanceM: calculateTotalDistance(draft.points),
      points: draft.points,
    }
    await optionsRef.current.saveSession(session)
    clearRecordingDraft()
    setPendingDraft(null)
    return session
  }

  const discardDraft = () => {
    clearRecordingDraft()
    setPendingDraft(null)
  }

  return {
    isRecording,
    recordedPoints,
    startedAtMs,
    pendingDraft,
    start,
    stop,
    recoverDraft,
    discardDraft,
  }
}
