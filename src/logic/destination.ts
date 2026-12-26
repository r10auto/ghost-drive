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
