import type { DriveRoute, LatLng } from '../types/drive'
import { cumulativeDistances, haversineMeters } from './geo'
import { getHeadingAtElapsed } from './ghostEngine'

/** スタート地点が現在地に近いとみなす距離 (m)。駐車場内の位置ずれを許容する */
export const AUTO_GHOST_START_RADIUS_M = 200
/** 現在地がゴーストルート上にあるとみなす距離 (m)。GPS誤差と車線差を許容する */
export const AUTO_GHOST_ROUTE_RADIUS_M = 100
/** 同時表示する自動ゴーストの上限。画面の見やすさと計算量のため */
export const AUTO_GHOST_LIMIT = 5
/** 進行方向の差がこれを超えたら逆向きとして除外する（度） */
export const AUTO_GHOST_MAX_HEADING_DIFF_DEG = 90

export interface NearestOnRoute {
  /** ルートから現在地までの距離 (m) */
  distanceM: number
  /** 対応地点のゴースト経過時間（秒） */
  elapsedSeconds: number
  /** 対応地点までのルート上距離 (m) */
  distanceAlongM: number
  point: LatLng
}

/**
 * ルートの各区間へ現在地を射影し、最も近い対応地点を求める。
 * 射影は緯度経度を局所平面として扱う近似（数km程度の区間では十分）。
 */
export function nearestOnRoute(route: DriveRoute, position: LatLng): NearestOnRoute {
  const points = route.points
  const distances = cumulativeDistances(points)
  let best: NearestOnRoute | null = null
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]
    const b = points[index]
    const cosLat = Math.cos((position.lat * Math.PI) / 180)
    const ax = (a.lng - position.lng) * cosLat
    const ay = a.lat - position.lat
    const bx = (b.lng - position.lng) * cosLat
    const by = b.lat - position.lat
    const dx = bx - ax
    const dy = by - ay
    const lengthSq = dx * dx + dy * dy
    const ratio =
      lengthSq === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSq))
    const point = {
      lat: a.lat + (b.lat - a.lat) * ratio,
      lng: a.lng + (b.lng - a.lng) * ratio,
    }
    const distanceM = haversineMeters(position, point)
    if (!best || distanceM < best.distanceM) {
      best = {
        distanceM,
        elapsedSeconds: a.elapsedSeconds + (b.elapsedSeconds - a.elapsedSeconds) * ratio,
        distanceAlongM:
          distances[index - 1] + (distances[index] - distances[index - 1]) * ratio,
        point,
      }
    }
  }
  if (best) return best
  const only = points[0]
  return {
    distanceM: haversineMeters(position, only),
    elapsedSeconds: only.elapsedSeconds,
    distanceAlongM: 0,
    point: only,
  }
}

export type AutoGhostMatch = 'start' | 'route'

export interface AutoGhostCandidate {
  route: DriveRoute
  match: AutoGhostMatch
  /** スタート地点までの距離 (m) */
  startDistanceM: number
  nearest: NearestOnRoute
  /** 対応地点から終点までのゴースト実績時間（秒）。小さいほど「速い」 */
  remainingGhostSec: number
}

function headingDifference(a: number, b: number): number {
  return Math.abs(((a - b + 540) % 360) - 180)
}

/**
 * 現在地に対して自動ゴースト候補を選ぶ。
 * 条件は「スタート地点が近い」または「現在地がルート上にある」。
 * 進行方向が分かる場合は逆向き（90度超）を除外する。
 * 並び順はスタート一致を優先し、次に対応地点から終点までの実績時間が
 * 短い順（先頭がベスト。途中合流は残りが短くて当然なため後ろに置く）、
 * 同程度なら新しい記録を優先し、上限件数まで返す。
 */
export function findAutoGhostCandidates(
  sessions: readonly DriveRoute[],
  position: LatLng,
  headingDegrees: number | null,
  limit = AUTO_GHOST_LIMIT,
): AutoGhostCandidate[] {
  const candidates: AutoGhostCandidate[] = []
  for (const route of sessions) {
    if (route.points.length < 2 || route.totalDurationSec <= 0) continue
    const startDistanceM = haversineMeters(position, route.points[0])
    const nearest = nearestOnRoute(route, position)
    const match: AutoGhostMatch | null =
      startDistanceM <= AUTO_GHOST_START_RADIUS_M
        ? 'start'
        : nearest.distanceM <= AUTO_GHOST_ROUTE_RADIUS_M
          ? 'route'
          : null
    if (!match) continue
    if (headingDegrees !== null) {
      const routeHeading = getHeadingAtElapsed(route, nearest.elapsedSeconds)
      if (
        routeHeading !== null &&
        headingDifference(headingDegrees, routeHeading) > AUTO_GHOST_MAX_HEADING_DIFF_DEG
      ) {
        continue
      }
    }
    candidates.push({
      route,
      match,
      startDistanceM,
      nearest,
      remainingGhostSec: Math.max(0, route.totalDurationSec - nearest.elapsedSeconds),
    })
  }
  return candidates
    .sort(
      (a, b) =>
        (a.match === 'start' ? 0 : 1) - (b.match === 'start' ? 0 : 1) ||
        a.remainingGhostSec - b.remainingGhostSec ||
        Date.parse(b.route.createdAt) - Date.parse(a.route.createdAt),
    )
    .slice(0, limit)
}

/** ルート冒頭で動き出した時点の経過時間。動き出しがなければ null */
export function movementStartElapsed(
  route: DriveRoute,
  moveDistanceM: number,
): number | null {
  const start = route.points[0]
  let previous = start
  let previousDistance = 0
  for (const point of route.points.slice(1)) {
    const distance = haversineMeters(start, point)
    if (distance >= moveDistanceM) {
      // 点が粗い記録でも、区間内で距離がしきい値を超えた時点を補間する
      const span = distance - previousDistance
      const ratio = span === 0 ? 0 : (moveDistanceM - previousDistance) / span
      return (
        previous.elapsedSeconds + (point.elapsedSeconds - previous.elapsedSeconds) * ratio
      )
    }
    previous = point
    previousDistance = distance
  }
  return null
}
