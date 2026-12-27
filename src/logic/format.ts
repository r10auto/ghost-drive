/** 表示用フォーマッタ（区間タイム・到着予測・統計で共用） */

/** 秒 → 「12分34秒」/「45秒」/「1時間2分」 */
export function formatDurationJa(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const secs = safe % 60
  if (hours > 0) return `${hours}時間${minutes}分`
  return minutes > 0 ? `${minutes}分${secs}秒` : `${secs}秒`
}

/** 符号付き秒 → 「+2分30秒」/「-45秒」/「±0秒」 */
export function formatSignedDurationJa(seconds: number): string {
  const rounded = Math.round(seconds)
  if (rounded === 0) return '±0秒'
  return `${rounded > 0 ? '+' : '-'}${formatDurationJa(Math.abs(rounded))}`
}

/** 分単位の符号付き差 → 「+3分」/「-2分」/「±0分」 */
export function formatSignedMinutesJa(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  if (minutes === 0) return '±0分'
  return `${minutes > 0 ? '+' : '-'}${Math.abs(minutes)}分`
}

/** epoch ms → 「14:32」 */
export function formatClockJa(epochMs: number): string {
  const date = new Date(epochMs)
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** m → 「5.2km」/「850m」 */
export function formatDistanceJa(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)}km` : `${Math.round(meters)}m`
}
