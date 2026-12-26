import type { TrackPoint } from '../types/drive'
import { haversineMeters } from '../logic/ghostEngine'

export interface GpsRecorderHandlers {
  onPoint: (point: TrackPoint) => void
  onError?: (message: string) => void
}

export interface GpsRecorder {
  stop: () => void
}

const MAX_ACCURACY_M = 40
const MIN_DISTANCE_M = 5

/**
 * GPS位置を記録する。精度の悪い点 (accuracy > 40m) と
 * 直前点から 5m 未満の点はノイズとして間引く。
 * 記録中は Screen Wake Lock で画面消灯を抑止する（非対応・エラー時は無視）。
 */
export function startGpsRecording(handlers: GpsRecorderHandlers): GpsRecorder {
  const startedAt = Date.now()
  let lastPoint: TrackPoint | null = null
  let wakeLock: WakeLockSentinel | null = null
  let stopped = false

  if ('wakeLock' in navigator) {
    navigator.wakeLock
      .request('screen')
      .then((sentinel) => {
        if (stopped) void sentinel.release().catch(() => undefined)
        else wakeLock = sentinel
      })
      .catch(() => undefined)
  }

  const watchId = navigator.geolocation.watchPosition(
    (position) => {
      const { latitude, longitude, speed, accuracy } = position.coords
      if (accuracy > MAX_ACCURACY_M) return
      const point: TrackPoint = {
        lat: latitude,
        lng: longitude,
        elapsedSeconds: (position.timestamp - startedAt) / 1000,
        speedMps: speed ?? undefined,
        accuracyM: accuracy,
        recordedAt: position.timestamp,
      }
      if (lastPoint && haversineMeters(lastPoint, point) < MIN_DISTANCE_M) return
      lastPoint = point
      handlers.onPoint(point)
    },
    (error) => {
      handlers.onError?.(`位置情報を取得できませんでした: ${error.message}`)
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
  )

  return {
    stop: () => {
      stopped = true
      navigator.geolocation.clearWatch(watchId)
      if (wakeLock) void wakeLock.release().catch(() => undefined)
      wakeLock = null
    },
  }
}
