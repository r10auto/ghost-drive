import type { Destination, DriveSession } from '../types/drive'
import { isGhostCandidate } from './destination'

/**
 * 目的地ごとの履歴・統計。
 *
 * 対象は実走行セッション（モック除外）のうち、終点が目的地から
 * 500m以内のもの（ゴースト候補と同じ基準）。出発地が違うセッションも
 * 含まれるため、平均距離も併記して比較の参考にできるようにする。
 *
 * 曜日・時間帯はセッション開始時刻（createdAt）のローカル時刻で判定する。
 * 時間帯は 朝 5-11時 / 昼 11-14時 / 午後 14-17時 / 夕方 17-19時 /
 * 夜 19-翌5時（深夜を含む）。
 */

export interface StatsBucket {
  label: string
  count: number
  /** 平均所要時間（秒）。対象がなければ null */
  averageSec: number | null
}

export interface DestinationStats {
  destination: Destination
  count: number
  averageSec: number | null
  fastestSec: number | null
  /** 直近セッションの所要時間と開始時刻 */
  latest: { durationSec: number; startedAt: string } | null
  averageDistanceM: number | null
  /** 月曜〜日曜 */
  byWeekday: StatsBucket[]
  /** 朝・昼・午後・夕方・夜 */
  byTimeBand: StatsBucket[]
}

const WEEKDAY_LABELS = ['月曜', '火曜', '水曜', '木曜', '金曜', '土曜', '日曜'] as const
const TIME_BAND_LABELS = ['朝', '昼', '午後', '夕方', '夜'] as const

function timeBandIndex(date: Date): number {
  const hour = date.getHours()
  if (hour >= 5 && hour < 11) return 0
  if (hour >= 11 && hour < 14) return 1
  if (hour >= 14 && hour < 17) return 2
  if (hour >= 17 && hour < 19) return 3
  return 4
}

function average(values: readonly number[]): number | null {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function buckets(labels: readonly string[], groups: number[][]): StatsBucket[] {
  return labels.map((label, index) => ({
    label,
    count: groups[index].length,
    averageSec: average(groups[index]),
  }))
}

export function calculateDestinationStats(
  destination: Destination,
  sessions: readonly DriveSession[],
): DestinationStats {
  const targets = sessions
    .filter(
      (session) =>
        session.source === 'recorded' &&
        session.points.length >= 2 &&
        session.totalDurationSec > 0 &&
        isGhostCandidate(session, destination),
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))

  const durations = targets.map((session) => session.totalDurationSec)
  const weekdayGroups: number[][] = WEEKDAY_LABELS.map(() => [])
  const timeBandGroups: number[][] = TIME_BAND_LABELS.map(() => [])
  for (const session of targets) {
    const startedAt = new Date(session.createdAt)
    if (Number.isNaN(startedAt.getTime())) continue
    // getDay(): 0=日曜 → 月曜始まりに変換
    weekdayGroups[(startedAt.getDay() + 6) % 7].push(session.totalDurationSec)
    timeBandGroups[timeBandIndex(startedAt)].push(session.totalDurationSec)
  }

  const latestSession = targets[targets.length - 1]
  return {
    destination,
    count: targets.length,
    averageSec: average(durations),
    fastestSec: durations.length > 0 ? Math.min(...durations) : null,
    latest: latestSession
      ? { durationSec: latestSession.totalDurationSec, startedAt: latestSession.createdAt }
      : null,
    averageDistanceM: average(targets.map((session) => session.totalDistanceM)),
    byWeekday: buckets(WEEKDAY_LABELS, weekdayGroups),
    byTimeBand: buckets(TIME_BAND_LABELS, timeBandGroups),
  }
}
