import type { DriveRoute, TrackPoint } from '../types/drive'
import { bearingDegrees, cumulativeDistances, haversineMeters } from './geo'

/** 経過時間におけるルート上の位置（線形補間） */
export function getInterpolatedPosition(
  route: DriveRoute,
  elapsedSeconds: number,
): TrackPoint {
  const points = route.points
  const clamped = Math.max(0, Math.min(elapsedSeconds, route.totalDurationSec))
  if (clamped <= points[0].elapsedSeconds) return points[0]
  if (clamped >= points[points.length - 1].elapsedSeconds) {
    return points[points.length - 1]
  }
  for (let index = 1; index < points.length; index += 1) {
    const next = points[index]
    const previous = points[index - 1]
    if (clamped <= next.elapsedSeconds) {
      const segmentDuration = next.elapsedSeconds - previous.elapsedSeconds
      const ratio =
        segmentDuration === 0 ? 0 : (clamped - previous.elapsedSeconds) / segmentDuration
      return {
        lat: previous.lat + (next.lat - previous.lat) * ratio,
        lng: previous.lng + (next.lng - previous.lng) * ratio,
        elapsedSeconds: clamped,
      }
    }
  }
  return points[points.length - 1]
}

/**
 * 経過時間における進行方向の方位角（度、北=0・東=90）。
 * 現在位置から前方15m以上離れた点への方位を使う（GPSの細かい揺れで
 * 向きが暴れないようにするため）。前方に点がなければ後方の点から求め、
 * 方向が定まらない（点が1つ以下・全て同位置）場合は null を返し、
 * 呼び出し側で直前の向きを維持する。
 */
export function getHeadingAtElapsed(
  route: DriveRoute,
  elapsedSeconds: number,
): number | null {
  const points = route.points
  if (points.length < 2) return null
  const position = getInterpolatedPosition(route, elapsedSeconds)
  for (const point of points) {
    if (point.elapsedSeconds <= elapsedSeconds) continue
    if (haversineMeters(position, point) >= 15) return bearingDegrees(position, point)
  }
  for (let index = points.length - 1; index >= 0; index -= 1) {
    const point = points[index]
    if (point.elapsedSeconds >= elapsedSeconds) continue
    if (haversineMeters(point, position) >= 15) return bearingDegrees(point, position)
  }
  return null
}

/** 経過時間ベースの進捗率 0..1 */
export function getRouteProgress(route: DriveRoute, elapsedSeconds: number): number {
  if (route.totalDurationSec <= 0) return 0
  return Math.max(0, Math.min(1, elapsedSeconds / route.totalDurationSec))
}

/** ルート始点から distanceM 進んだ地点に到達した経過時間（秒） */
export function elapsedSecondsAtDistance(route: DriveRoute, distanceM: number): number {
  const points = route.points
  const distances = cumulativeDistances(points)
  const total = distances[distances.length - 1]
  const target = Math.max(0, Math.min(distanceM, total))
  for (let index = 1; index < points.length; index += 1) {
    if (target <= distances[index]) {
      const segment = distances[index] - distances[index - 1]
      const ratio = segment === 0 ? 0 : (target - distances[index - 1]) / segment
      return (
        points[index - 1].elapsedSeconds +
        (points[index].elapsedSeconds - points[index - 1].elapsedSeconds) * ratio
      )
    }
  }
  return route.totalDurationSec
}

/** 経過時間までにルート上を進んだ距離 (m) */
export function distanceAtElapsed(route: DriveRoute, elapsedSeconds: number): number {
  const points = route.points
  const distances = cumulativeDistances(points)
  const clamped = Math.max(0, Math.min(elapsedSeconds, route.totalDurationSec))
  for (let index = 1; index < points.length; index += 1) {
    if (clamped <= points[index].elapsedSeconds) {
      const segmentDuration = points[index].elapsedSeconds - points[index - 1].elapsedSeconds
      const ratio =
        segmentDuration === 0
          ? 0
          : (clamped - points[index - 1].elapsedSeconds) / segmentDuration
      return distances[index - 1] + (distances[index] - distances[index - 1]) * ratio
    }
  }
  return distances[distances.length - 1]
}

/**
 * タイム差（秒）。正なら現在ルートがリード、負なら遅れ。
 * 現在ルートの進捗率と同じ地点にゴーストが到達した時刻との差。
 */
export function calculateDelta(
  currentRoute: DriveRoute,
  ghostRoute: DriveRoute,
  elapsedSeconds: number,
): number {
  const progress = getRouteProgress(currentRoute, elapsedSeconds)
  const ghostTotal = cumulativeDistances(ghostRoute.points).at(-1) ?? 0
  const ghostArrivalSeconds = elapsedSecondsAtDistance(ghostRoute, ghostTotal * progress)
  return ghostArrivalSeconds - elapsedSeconds
}
