import type { DriveRoute, LatLng } from '../types/drive'
import {
  AUTO_GHOST_START_RADIUS_M,
  movementStartElapsed,
  nearestOnRoute,
  type AutoGhostCandidate,
} from './autoGhost'
import { haversineMeters } from './geo'

/** 動き出したとみなすスタート地点からの距離 (m)。GPS誤差より大きく、発進直後に判定できる値 */
export const GHOST_SYNC_MOVE_M = 30

export interface GhostSyncState {
  /** 同期開始時点のゴースト経過時間（秒） */
  offsetSec: number
  /** 同期開始時点の記録経過時間（秒） */
  startedAtElapsedSec: number
}

/** 同期開始前の待機位置（ゴースト経過時間） */
export function ghostWaitingOffset(
  route: DriveRoute,
  position: LatLng,
  candidate?: AutoGhostCandidate,
): number {
  const isStartMatch =
    candidate?.match === 'start' ||
    (!candidate && haversineMeters(position, route.points[0]) <= AUTO_GHOST_START_RADIUS_M)
  if (isStartMatch) {
    // ゴースト冒頭の停車時間をスキップし、動き出した時点から始める
    return movementStartElapsed(route, GHOST_SYNC_MOVE_M) ?? 0
  }
  // 途中合流: 現在地に対応する地点から始める（位置同期）
  return candidate?.nearest?.elapsedSeconds ?? nearestOnRoute(route, position).elapsedSeconds
}

/** 同期状態から現在のゴースト経過時間を求める。未同期なら待機位置 */
export function ghostElapsedWithSync(
  sync: GhostSyncState | undefined,
  waitingOffsetSec: number,
  elapsedSeconds: number,
  totalDurationSec: number,
): number {
  if (!sync) return Math.min(waitingOffsetSec, totalDurationSec)
  return Math.min(
    sync.offsetSec + Math.max(0, elapsedSeconds - sync.startedAtElapsedSec),
    totalDurationSec,
  )
}
