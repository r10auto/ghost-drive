import type { Destination, DriveRoute } from '../types/drive'
import { ARRIVAL_RADIUS_M, distanceToDestination, ghostElapsedAtRemaining } from './destination'
import { distanceAtElapsed, getInterpolatedPosition } from './ghostEngine'

/**
 * 到着予測。
 *
 * 計算方式:
 * - 主方式は「直近ペース」: 直近120秒（開始から120秒未満なら開始以降）に
 *   ルート上を進んだ距離から平均速度を求め、残り距離をその速度で割る。
 *   残り距離は目的地までの直線距離に、ゴーストの「走行距離 ÷ 開始時の
 *   直線距離」の比（1〜1.5倍に制限）を掛けて道路距離らしく補正する。
 * - 信号待ち等で直近速度が極端に落ちた場合は、全体平均速度の40%を
 *   下限として予測が際限なく遅くならないようにする。
 * - 開始直後（30秒未満、または移動50m未満）で直近ペースが取れない場合は、
 *   ゴーストが同じ残り距離から到着までにかかった時間で代用する。
 *   ゴーストも使えない場合は全体平均ペース、それも無ければ予測なし。
 *
 * 前提・限界: 信号・渋滞・経路変更で大きく変動する目安。残り距離は
 * 直線距離ベースの近似で、実際の道路距離とは異なる。
 *
 * 到着予測時刻: 記録中は「現在時刻＋残り予測時間」。再生中は
 * 「セッション開始時刻＋予測所要時間」（当時の到着予測の再現）。
 */

export type ArrivalEstimateBasis = 'recent' | 'ghost' | 'average'

export interface ArrivalEstimate {
  /** 到着までの残り予測時間（秒） */
  remainingSec: number
  /** 出発から到着までの予測所要時間（秒） */
  predictedTotalSec: number
  /** 到着予測時刻 (epoch ms) */
  arrivalAtMs: number
  /** ゴーストの到着経過時間（秒） */
  ghostArrivalSec: number
  /** ゴースト到着との差（秒）。正ならゴーストより早く着く予測 */
  diffVsGhostSec: number
  /** 計算に使った方式 */
  basis: ArrivalEstimateBasis
  /** 目的地までの残り直線距離 (m) */
  remainingM: number
}

const RECENT_WINDOW_SEC = 120
const MIN_ELAPSED_FOR_RECENT_SEC = 30
const MIN_TRAVELED_FOR_RECENT_M = 50

export interface ArrivalEstimateInput {
  currentRoute: DriveRoute
  ghostRoute: DriveRoute
  destination: Destination
  elapsedSeconds: number
  isRecording: boolean
  /** 記録中の到着時刻計算に使う現在時刻 (epoch ms)。テスト・再現用に注入可能 */
  nowMs?: number
}

export function estimateArrival(input: ArrivalEstimateInput): ArrivalEstimate | null {
  const { currentRoute, ghostRoute, destination, elapsedSeconds, isRecording } = input
  const position = getInterpolatedPosition(currentRoute, elapsedSeconds)
  const remainingM = distanceToDestination(position, destination)
  const ghostArrivalSec =
    ghostElapsedAtRemaining(ghostRoute, destination, ARRIVAL_RADIUS_M) ??
    ghostRoute.totalDurationSec

  const finish = (remainingSec: number, basis: ArrivalEstimateBasis): ArrivalEstimate => {
    const predictedTotalSec = elapsedSeconds + remainingSec
    const startedAtMs = Date.parse(currentRoute.createdAt)
    const arrivalAtMs = isRecording
      ? (input.nowMs ?? Date.now()) + remainingSec * 1000
      : (Number.isFinite(startedAtMs) ? startedAtMs : Date.now()) +
        predictedTotalSec * 1000
    return {
      remainingSec,
      predictedTotalSec,
      arrivalAtMs,
      ghostArrivalSec,
      diffVsGhostSec: ghostArrivalSec - predictedTotalSec,
      basis,
      remainingM,
    }
  }

  if (remainingM <= ARRIVAL_RADIUS_M) return finish(0, 'recent')

  // 残り道路距離の近似（ゴーストの迂回率で補正）
  const ghostStartRemainingM = distanceToDestination(ghostRoute.points[0], destination)
  const detourRatio =
    ghostStartRemainingM > 0
      ? Math.min(1.5, Math.max(1, ghostRoute.totalDistanceM / ghostStartRemainingM))
      : 1
  const remainingRoadM = remainingM * detourRatio

  const traveledM = distanceAtElapsed(currentRoute, elapsedSeconds)
  const averageSpeedMps = elapsedSeconds > 0 ? traveledM / elapsedSeconds : 0

  // 主方式: 直近ペース
  if (elapsedSeconds >= MIN_ELAPSED_FOR_RECENT_SEC && traveledM >= MIN_TRAVELED_FOR_RECENT_M) {
    const windowSec = Math.min(RECENT_WINDOW_SEC, elapsedSeconds)
    const recentTraveledM =
      traveledM - distanceAtElapsed(currentRoute, elapsedSeconds - windowSec)
    const recentSpeedMps = recentTraveledM / windowSec
    const effectiveSpeedMps = Math.max(recentSpeedMps, averageSpeedMps * 0.4)
    if (effectiveSpeedMps > 0.5) {
      return finish(remainingRoadM / effectiveSpeedMps, 'recent')
    }
  }

  // 代用: ゴーストが同じ残り距離から到着までにかかった時間
  const ghostAtRemaining = ghostElapsedAtRemaining(ghostRoute, destination, remainingM)
  if (ghostAtRemaining !== null && ghostArrivalSec > ghostAtRemaining) {
    return finish(ghostArrivalSec - ghostAtRemaining, 'ghost')
  }

  // 最終手段: 全体平均ペース
  if (averageSpeedMps > 0.5) {
    return finish(remainingRoadM / averageSpeedMps, 'average')
  }

  return null
}
