/**
 * セッション名の自動生成。
 *
 * 目的地が分かれば「会社 12/27朝」、分からなければ「12/27朝」のように
 * 開始日＋時間帯ラベルで名前を付ける。自動名は初期値で、保存後に
 * ユーザーがリネームできる。
 *
 * 出発地名は現状保持していないため使わないが、将来出発地ラベルを
 * 記録できるようになったら originName を渡すだけで
 * 「自宅→会社 12/27朝」形式になる。
 */

export interface SessionNameInput {
  /** 記録開始時刻 */
  startedAt: Date
  /** 目的地名（設定されていれば） */
  destinationName?: string | null
  /** 出発地名（将来用。現在は未保持のため通常 undefined） */
  originName?: string | null
  /** 既存セッション名。同名がある場合は開始時刻を付けて区別する */
  existingNames?: readonly string[]
}

/** 開始時刻の時間帯ラベル */
export function timeOfDayLabel(date: Date): string {
  const hour = date.getHours()
  if (hour >= 5 && hour < 11) return '朝'
  if (hour >= 11 && hour < 14) return '昼'
  if (hour >= 14 && hour < 17) return '午後'
  if (hour >= 17 && hour < 19) return '夕方'
  if (hour >= 19 && hour < 23) return '夜'
  return '深夜'
}

function formatStartTime(date: Date): string {
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function generateSessionName(input: SessionNameInput): string {
  const { startedAt, destinationName, originName, existingNames = [] } = input
  const dateLabel = `${startedAt.getMonth() + 1}/${startedAt.getDate()}${timeOfDayLabel(startedAt)}`
  const routeLabel =
    originName && destinationName
      ? `${originName}→${destinationName}`
      : (destinationName ?? originName ?? null)
  const base = routeLabel ? `${routeLabel} ${dateLabel}` : dateLabel

  if (!existingNames.includes(base)) return base
  const withTime = `${base} ${formatStartTime(startedAt)}`
  if (!existingNames.includes(withTime)) return withTime
  let suffix = 2
  while (existingNames.includes(`${withTime} (${suffix})`)) suffix += 1
  return `${withTime} (${suffix})`
}
