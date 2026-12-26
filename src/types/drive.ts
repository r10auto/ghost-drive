export interface TrackPoint {
  lat: number
  lng: number
  elapsedSeconds: number
  /** GPSが返す速度 (m/s)。モックや取得できない場合は undefined */
  speedMps?: number
  /** GPSの水平精度 (m) */
  accuracyM?: number
  /** 記録した実時刻 (epoch ms) */
  recordedAt?: number
}

export type DriveSource = 'mock' | 'recorded'

export interface DriveSession {
  id: string
  name: string
  shortName: string
  description?: string
  source: DriveSource
  /** 作成日時 (ISO文字列) */
  createdAt: string
  totalDurationSec: number
  totalDistanceM: number
  points: TrackPoint[]
}

/** 再生・ゴースト比較の対象ルート。セッションそのものを使う */
export type DriveRoute = DriveSession

export interface PlaybackState {
  currentRouteId: string
  ghostRouteId: string
  elapsedSeconds: number
  speed: 1 | 5 | 10 | 20
  isPlaying: boolean
}
