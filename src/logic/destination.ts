import type { Destination, DriveRoute, LatLng } from '../types/drive'
import { haversineMeters } from './geo'
import { getInterpolatedPosition } from './ghostEngine'

/** ゴースト候補とみなす「セッション終点と目的地の距離」上限 (m) */
export const GHOST_CANDIDATE_RADIUS_M = 500
/** 到達とみなす目的地までの距離 (m) */
export const ARRIVAL_RADIUS_M = 100

export function sessionEndPoint(route: DriveRoute): LatLng {
  return route.points[route.points.length - 1]
}

/** セッションの終点が目的地に近いか（ゴースト比較が意味を持つか） */
export function isGhostCandidate(route: DriveRoute, destination: Destination): boolean {
  return haversineMeters(sessionEndPoint(route), destination) <= GHOST_CANDIDATE_RADIUS_M
}

export function distanceToDestination(point: LatLng, destination: Destination): number {
  return haversineMeters(point, destination)
}

/**
 * ベストゴースト（その目的地への過去最速セッション）を選ぶ。
 *
 * 候補は終点が目的地から GHOST_CANDIDATE_RADIUS_M 以内のセッション。
 * ただし距離が大きく違うセッション（途中から記録開始した等）は
 * 所要時間が短くて当然なので、最長距離の80%以上の距離があるものを
 * 「同程度の距離」とみなし、その中で所要時間最短を選ぶ。
 * 同点の場合は距離が長い方（同時間で長距離＝速い）を優先する。
 * 候補がなければ null。
 */
export function findBestGhostCandidate(
  sessions: readonly DriveRoute[],
  destination: Destination,
  excludeSessionId?: string,
): DriveRoute | null {
  const candidates = sessions.filter(
    (session) =>
      session.id !== excludeSessionId &&
      session.points.length >= 2 &&
      session.totalDurationSec > 0 &&
      isGhostCandidate(session, destination),
  )
  if (candidates.length === 0) return null

  const longestDistanceM = Math.max(...candidates.map((session) => session.totalDistanceM))
  const comparable = candidates.filter(
    (session) => session.totalDistanceM >= longestDistanceM * 0.8,
  )
  const pool = comparable.length > 0 ? comparable : candidates
  return [...pool].sort(
    (a, b) =>
      a.totalDurationSec - b.totalDurationSec || b.totalDistanceM - a.totalDistanceM,
  )[0]
}

/**
 * ゴーストが「目的地までの残り距離が remainingM 以下」になった最初の経過時間。
 * 到達していない場合は null。
 */
export function ghostElapsedAtRemaining(
  ghostRoute: DriveRoute,
  destination: Destination,
  remainingM: number,
): number | null {
  const points = ghostRoute.points
  let previousRemaining = haversineMeters(points[0], destination)
  if (previousRemaining <= remainingM) return points[0].elapsedSeconds
  for (let index = 1; index < points.length; index += 1) {
    const remaining = haversineMeters(points[index], destination)
    if (remaining <= remainingM) {
      const span = previousRemaining - remaining
      const ratio = span === 0 ? 0 : (previousRemaining - remainingM) / span
      return (
        points[index - 1].elapsedSeconds +
        (points[index].elapsedSeconds - points[index - 1].elapsedSeconds) * ratio
      )
    }
    previousRemaining = remaining
  }
  return null
}

/**
 * 目的地までの残り距離ベースのタイム差（秒）。正ならリード。
 * 現在位置の残り距離と同じ残り距離にゴーストが到達した時刻との差なので、
 * 出発地やルートが多少違っても「目的地まであと何mの地点で何秒差か」を比べられる。
 * ゴーストがその残り距離まで到達していない場合は null。
 */
export function calculateDeltaToDestination(
  currentPosition: LatLng,
  ghostRoute: DriveRoute,
  elapsedSeconds: number,
  destination: Destination,
): number | null {
  const remainingM = haversineMeters(currentPosition, destination)
  const ghostElapsed = ghostElapsedAtRemaining(ghostRoute, destination, remainingM)
  if (ghostElapsed === null) return null
  return ghostElapsed - elapsedSeconds
}

/** 現在ルートの現在位置（再生・記録共通） */
export function currentPositionAt(route: DriveRoute, elapsedSeconds: number): LatLng {
  return getInterpolatedPosition(route, elapsedSeconds)
}
