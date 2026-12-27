import { calculateTotalDistance } from '../logic/geo'
import { generateSessionName } from '../logic/sessionName'
import type { DriveSession, TrackPoint } from '../types/drive'
import { saveRecordedSession } from './driveStorage'

/**
 * GPSロガーアプリ等が書き出すGPXファイルの取り込み。
 *
 * ブラウザ記録は画面を前に出していないと止まるため、ロガーで記録した
 * 軌跡を後からセッション化できるようにする保険。走行中のリアルタイム
 * 比較はできないが、再生・ゴースト選択・統計は通常セッションと同様に働く。
 */

/** 保存するポイント数の上限。超えたら等間隔に間引く（先頭・末尾は保持） */
export const MAX_GPX_POINTS = 2000

function childText(element: Element, localName: string): string | null {
  for (const child of element.children) {
    if (child.localName === localName) {
      const text = child.textContent?.trim()
      return text ? text : null
    }
  }
  return null
}

function elementsByLocalName(root: Document | Element, localName: string): Element[] {
  return Array.from(root.getElementsByTagNameNS('*', localName))
}

/** trk/name → metadata/name の順で名前を探す */
function findTrackName(doc: Document): string | null {
  for (const track of elementsByLocalName(doc, 'trk')) {
    const name = childText(track, 'name')
    if (name) return name
  }
  for (const metadata of elementsByLocalName(doc, 'metadata')) {
    const name = childText(metadata, 'name')
    if (name) return name
  }
  return null
}

function parseTrackPoint(element: Element, index: number): { point: TrackPoint; timeMs: number } {
  const lat = Number(element.getAttribute('lat'))
  const lng = Number(element.getAttribute('lon'))
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new Error(`${index + 1}番目のポイントの緯度・経度が正しくありません`)
  }
  const timeText = childText(element, 'time')
  const timeMs = timeText ? Date.parse(timeText) : Number.NaN
  if (!Number.isFinite(timeMs)) {
    throw new Error(`${index + 1}番目のポイントに時刻がありません`)
  }
  const speedText = childText(element, 'speed')
  const speedMps = speedText === null ? Number.NaN : Number(speedText)
  return {
    timeMs,
    point: {
      lat,
      lng,
      elapsedSeconds: 0, // 後で開始時刻からの経過に直す
      recordedAt: timeMs,
      ...(Number.isFinite(speedMps) && speedMps >= 0 ? { speedMps } : {}),
    },
  }
}

/** 等間隔に間引く。先頭と末尾は必ず残す */
function thinPoints(points: TrackPoint[], maxPoints: number): TrackPoint[] {
  if (points.length <= maxPoints) return points
  const stride = (points.length - 1) / (maxPoints - 1)
  const thinned: TrackPoint[] = []
  for (let index = 0; index < maxPoints; index += 1) {
    thinned.push(points[Math.round(index * stride)])
  }
  return thinned
}

/**
 * GPXテキストをDriveSessionに変換する。形式が壊れている場合は例外を投げ、
 * 呼び出し側で既存データを壊さずエラー表示できるようにする。
 */
export function parseGpx(text: string, existingNames: readonly string[] = []): DriveSession {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (elementsByLocalName(doc, 'parsererror').length > 0 || !doc.documentElement) {
    throw new Error('GPXファイルとして読み取れませんでした')
  }

  // 複数trk/trksegは出現順に結合する（セグメント間の時間の空きはそのまま残る）
  const trackPoints = elementsByLocalName(doc, 'trkpt')
  if (trackPoints.length < 2) {
    throw new Error('GPXに軌跡ポイント（trkpt）が2点以上ありません')
  }

  const parsed = trackPoints.map((element, index) => parseTrackPoint(element, index))
  const startedAtMs = parsed[0].timeMs
  let previousElapsed = 0
  const points = parsed.map(({ point, timeMs }) => {
    // 時刻が逆行するポイントがあっても経過時間が戻らないようにする
    const elapsedSeconds = Math.max(previousElapsed, (timeMs - startedAtMs) / 1000)
    previousElapsed = elapsedSeconds
    return { ...point, elapsedSeconds }
  })
  if (points[points.length - 1].elapsedSeconds <= 0) {
    throw new Error('GPXの軌跡の時間が0のため取り込めません')
  }

  const startedAt = new Date(startedAtMs)
  const name =
    findTrackName(doc) ?? generateSessionName({ startedAt, existingNames })
  const thinned = thinPoints(points, MAX_GPX_POINTS)

  return {
    id: crypto.randomUUID(),
    name,
    shortName: name,
    description: 'GPXインポート',
    source: 'recorded',
    createdAt: startedAt.toISOString(),
    totalDurationSec: points[points.length - 1].elapsedSeconds,
    totalDistanceM: calculateTotalDistance(points),
    points: thinned,
  }
}

export async function importGpxFile(
  file: File,
  existingNames: readonly string[] = [],
): Promise<DriveSession> {
  const session = parseGpx(await file.text(), existingNames)
  await saveRecordedSession(session)
  return session
}
