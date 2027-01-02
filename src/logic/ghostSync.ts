import type { DriveRoute, LatLng } from '../types/drive'
import {
  AUTO_GHOST_START_RADIUS_M,
  movementStartElapsed,
  nearestOnRoute,
  type AutoGhostCandidate,
} from './autoGhost'
import { haversineMeters } from './geo'

/**
 * ゴースト冒頭の停車をスキップし、動き出した時点から始めるための距離 (m)。
 * スタート地点からこの距離まで進んだ時点をゴーストの開始位置とする。
 */
export const GHOST_SYNC_MOVE_M = 30
/**
 * ゴースト開始地点に近づいたとみなす距離 (m)。
 * GPS誤差と車線差を許容しつつ、開始地点の近くで合わせられる値。
 */
export const GHOST_START_RADIUS_M = 25
/**
 * 自動開始に必要な、候補になってからの最小走行距離 (m)。
 * 開始地点と現在地が一致していても、動き出すまでは待機させる
 * （GPSのふらつきだけで開始しないためでもある）。
 */
export const GHOST_MIN_MOVE_M = 10
/**
 * 走行距離フォールバックの上限 (m)。自動候補の開始地点は最大でも
 * スタート一致の200m以内なので通常は効かないが、手動選択で遠くの
 * ゴーストを表示した場合に待機しっぱなしにならないようにする。
 */
export const GHOST_FALLBACK_MAX_M = 200

export interface GhostSyncState {
  /** 同期開始時点のゴースト経過時間（秒） */
  offsetSec: number
  /** 同期開始時点の記録経過時間（秒） */
  startedAtElapsedSec: number
}

/** 候補になってから開始するまでの待機状態（ゴーストごと） */
export interface GhostWaitState {
  /** 開始地点。スタート一致ならスタート地点、途中合流なら現在地対応地点 */
  anchor: LatLng
  /** 開始時点のゴースト経過時間（秒）。待機中の表示位置でもある */
  offsetSec: number
  /** 候補になった時点で開始地点まであった距離 (m) */
  initialDistanceM: number
  /** 候補になった時点の自分の走行距離 (m) */
  candidateAtTraveledM: number
  /** 候補になった時点の現在地。記録点が疎で走行距離が取れない場合の補完に使う */
  candidatePosition: LatLng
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

/**
 * 候補になったゴーストの待機状態を作る。開始地点はこの時点で固定し、
 * 以後は現在地が動いてもずらさない（開始地点に合わせて開始するため）。
 */
export function createGhostWait(
  route: DriveRoute,
  position: LatLng,
  candidate: AutoGhostCandidate | undefined,
  traveledM: number,
): GhostWaitState {
  const isStartMatch =
    candidate?.match === 'start' ||
    (!candidate && haversineMeters(position, route.points[0]) <= AUTO_GHOST_START_RADIUS_M)
  const anchor = isStartMatch
    ? route.points[0]
    : (candidate?.nearest?.point ?? nearestOnRoute(route, position).point)
  return {
    anchor,
    offsetSec: ghostWaitingOffset(route, position, candidate),
    initialDistanceM: haversineMeters(position, anchor),
    candidateAtTraveledM: traveledM,
    candidatePosition: position,
  }
}

/**
 * 待機中ゴーストを開始すべきか。
 * - 開始地点から GHOST_START_RADIUS_M 以内に入ったら開始する
 *   （最初から圏内だった場合は、入ったことにはならないので下の距離で判定する）
 * - 近づかない場合（逆方向へ走るなど）は、候補になった時点で開始地点まで
 *   あった距離分だけ走ったら開始する。同じだけ進んだ時点から比較が始まる
 * - どちらも、候補になってから GHOST_MIN_MOVE_M 以上走ってから
 *   （動き出す前に開始しない）
 */
export function shouldStartGhost(
  wait: GhostWaitState,
  position: LatLng,
  traveledM: number,
): boolean {
  // 候補時点からの変位は走行距離の下限になる（経路長は直線距離以上）。
  // 記録開始直後など記録点が疎で走行距離が取れない場合を補う
  const traveledSinceCandidateM = Math.max(
    traveledM - wait.candidateAtTraveledM,
    haversineMeters(wait.candidatePosition, position),
  )
  if (traveledSinceCandidateM < GHOST_MIN_MOVE_M) return false
  if (
    wait.initialDistanceM > GHOST_START_RADIUS_M &&
    haversineMeters(position, wait.anchor) <= GHOST_START_RADIUS_M
  ) {
    return true
  }
  return (
    traveledSinceCandidateM >= Math.min(wait.initialDistanceM, GHOST_FALLBACK_MAX_M)
  )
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
