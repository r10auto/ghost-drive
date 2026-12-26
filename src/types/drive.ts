export interface LatLng {
  lat: number
  lng: number
}

export interface TrackPoint extends LatLng {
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


/** 保存済みの目的地 */
export interface Destination extends LatLng {
  id: string
  name: string
  createdAt: string
}
