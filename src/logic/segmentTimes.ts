import type { Destination, DriveRoute } from '../types/drive'
import { haversineMeters } from './geo'

/**
 * 区間タイム。
 *
 * 区間の分け方: 「目的地までの残り距離（直線距離）」を4等分する。
 * タイム差（残り距離ベース）と同じ物差しなので、出発地やルートが
 * 多少違っても「残り◯km〜◯kmの区間で何秒差がついたか」を比べられる。
 * 基準になる残り距離は、自分・ゴーストの開始時点の残り距離の大きい方。
 * 開始時点で既に区間境界より内側にいる側は、その区間を出発時刻（0秒）から
 * 数える（開始距離の差も区間1の差に含まれる）。
 *
 * 再生時は両ルートとも全区間を表示する（過去セッション同士の振り返り）。
 * 記録中は自分側の未到達区間を未確定（null）とし、進行中の区間は
 * 「進行中」と分かるよう state で示す。
 */

export const SEGMENT_COUNT = 4

export interface SegmentTime {
  /** 1始まりの区間番号 */
  index: number
  /** 区間開始時点の残り距離 (m) */
  fromRemainingM: number
  /** 区間終了時点の残り距離 (m)。最終区間は 0 */
  toRemainingM: number
  /** 自分の区間所要時間（秒）。未到達なら null */
  currentSec: number | null
  /** ゴーストの区間所要時間（秒）。到達していなければ null */
  ghostSec: number | null
  /** 差（秒）。正なら自分の方が速い。どちらか未確定なら null */
  diffSec: number | null
  /** 自分側の状態: 完了 / 進行中（記録中のみ）/ 未到達 */
  state: 'done' | 'current' | 'upcoming'
}

/**
 * ルートが「残り距離 remainingM 以下」に最初に入った経過時間（秒）。
 * 開始時点で既に内側なら 0、最後まで入らなければ null。
 * 点間は残り距離の線形補間。
 */
function elapsedAtRemaining(
  route: DriveRoute,
  destination: Destination,
  remainingM: number,
): number | null {
  const points = route.points
  let previousRemaining = haversineMeters(points[0], destination)
  if (previousRemaining <= remainingM) return 0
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

export interface SegmentTimesInput {
  currentRoute: DriveRoute
  ghostRoute: DriveRoute
  destination: Destination
  /** 現在の経過時間（秒）。記録中の進行中区間の判定に使う */
  elapsedSeconds: number
  /** 記録中（自分側が未完成）かどうか */
  isRecording: boolean
}

export function calculateSegmentTimes(input: SegmentTimesInput): SegmentTime[] {
  const { currentRoute, ghostRoute, destination, elapsedSeconds, isRecording } = input
  const referenceRemainingM = Math.max(
    haversineMeters(currentRoute.points[0], destination),
    haversineMeters(ghostRoute.points[0], destination),
  )
  if (referenceRemainingM <= 0) return []

  // 境界の残り距離: [基準, 75%, 50%, 25%, 0]
  const boundaries = Array.from({ length: SEGMENT_COUNT + 1 }, (_, i) =>
    i === SEGMENT_COUNT ? 0 : referenceRemainingM * (1 - i / SEGMENT_COUNT),
  )
  const currentCrossings = boundaries.map((remaining) =>
    elapsedAtRemaining(currentRoute, destination, remaining),
  )
  const ghostCrossings = boundaries.map((remaining) =>
    elapsedAtRemaining(ghostRoute, destination, remaining),
  )

  return boundaries.slice(0, SEGMENT_COUNT).map((fromRemainingM, i) => {
    const currentStart = currentCrossings[i]
    const currentEnd = currentCrossings[i + 1]
    const ghostStart = ghostCrossings[i]
    const ghostEnd = ghostCrossings[i + 1]

    const currentSec =
      currentStart !== null && currentEnd !== null ? currentEnd - currentStart : null
    const ghostSec =
      ghostStart !== null && ghostEnd !== null ? ghostEnd - ghostStart : null

    let state: SegmentTime['state'] = 'upcoming'
    if (currentSec !== null) state = 'done'
    else if (
      isRecording &&
      currentStart !== null &&
      currentStart <= elapsedSeconds &&
      (currentEnd === null || elapsedSeconds < currentEnd)
    ) {
      state = 'current'
    }

    return {
      index: i + 1,
      fromRemainingM,
      toRemainingM: boundaries[i + 1],
      currentSec,
      ghostSec,
      diffSec:
        currentSec !== null && ghostSec !== null ? ghostSec - currentSec : null,
      state,
    }
  })
}
