import type { DriveRoute, LatLng } from '../types/drive'
import { nearestOnRoute } from './autoGhost'
import { haversineMeters } from './geo'

export interface ProvisionalArrival {
  route: DriveRoute
  /** 仮ゴール（ゴースト終点）までの直線距離 (m) */
  remainingStraightM: number
  /** ゴーストが現在地対応地点から終点までにかかった実績時間（秒） */
  ghostRemainingSec: number
  /** 自分が仮ゴールまでにかかる予測時間（秒）。直線距離÷平均速度の概算 */
  ownRemainingSec: number | null
  /** ゴーストより何秒早く着く見込みか（正=早い、負=遅い）。速度不明時は null */
  diffSec: number | null
}

/**
 * 仮ゴール（ゴースト終点）への到着予測比較。
 * ゴールは事前には分からない前提で、ゴースト終点を仮ゴールとして
 * 「このペースだとゴーストより早く着くか」を概算する。
 * 自分側は経路探索なしのため残り直線距離÷平均速度であり、
 * 実際の道路距離とは異なる概算である。
 */
export function provisionalArrival(
  ghostRoute: DriveRoute,
  currentPosition: LatLng,
  averageSpeedMps: number,
): ProvisionalArrival {
  const end = ghostRoute.points[ghostRoute.points.length - 1]
  const remainingStraightM = haversineMeters(currentPosition, end)
  const nearest = nearestOnRoute(ghostRoute, currentPosition)
  const ghostRemainingSec = Math.max(0, ghostRoute.totalDurationSec - nearest.elapsedSeconds)
  const ownRemainingSec =
    averageSpeedMps > 0.5 ? remainingStraightM / averageSpeedMps : null
  return {
    route: ghostRoute,
    remainingStraightM,
    ghostRemainingSec,
    ownRemainingSec,
    diffSec: ownRemainingSec === null ? null : ghostRemainingSec - ownRemainingSec,
  }
}
