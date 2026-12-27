import type { Destination, DriveSession, TrackPoint } from '../types/drive'
import { calculateTotalDistance } from '../logic/geo'
import {
  listRecordedSessions,
  replaceAllRecordedSessions,
} from './driveStorage'
import {
  listDestinations,
  replaceAllDestinations,
  saveSelectedDestinationId,
} from './destinationStorage'
import {
  clearRecordingDraft,
  loadRecordingDraft,
  saveRecordingDraft,
  type RecordingDraft,
} from './recordingDraft'

/**
 * 全データのバックアップ / 復元（クラウド同期の代替・前段）。
 *
 * 対象: 実走行セッション（モック除外）、目的地、選択状態
 * （再生ルート/ゴースト/選択中目的地）、中断記録の下書き。
 * 1つのJSONファイルに書き出し、読み込みで復元する。将来クラウド同期を
 * 実装する場合も、この形式をそのまま同期単位にできる想定
 * （方式検討は docs/cloud-sync.md）。
 *
 * 復元モード:
 * - merge（マージ）: IDが同じものはバックアップ側で上書きし、新規は追加。
 *   バックアップに無い既存データは保持する。下書きはバックアップに
 *   含まれる場合のみ上書きする。
 * - replace（置換）: 既存のセッション・目的地をすべて削除し、
 *   バックアップの内容だけにする。下書きもバックアップの内容に合わせる
 *   （無ければ削除）。
 * 選択状態はどちらのモードでもバックアップ側を適用する
 * （存在しないIDは既定に戻す）。
 */

export const BACKUP_APP_ID = 'ghost-drive'
export const BACKUP_VERSION = 1

export interface BackupSelection {
  currentRouteId: string | null
  ghostRouteId: string | null
  selectedDestinationId: string | null
}

export interface GhostDriveBackup {
  app: typeof BACKUP_APP_ID
  version: number
  exportedAt: string
  sessions: DriveSession[]
  destinations: Destination[]
  selection: BackupSelection
  recordingDraft: RecordingDraft | null
}

export type RestoreMode = 'merge' | 'replace'

export interface RestoreResult {
  sessionCount: number
  destinationCount: number
  selection: BackupSelection
  restoredDraft: boolean
}

export function createBackup(input: {
  sessions: readonly DriveSession[]
  destinations: readonly Destination[]
  selection: BackupSelection
}): GhostDriveBackup {
  return {
    app: BACKUP_APP_ID,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    // モックはアプリ同梱データなのでバックアップ対象外
    sessions: input.sessions.filter((session) => session.source === 'recorded'),
    destinations: [...input.destinations],
    selection: input.selection,
    recordingDraft: loadRecordingDraft(),
  }
}

export function downloadBackup(backup: GhostDriveBackup): void {
  const now = new Date()
  const stamp =
    `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}` +
    `${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}` +
    `${String(now.getMinutes()).padStart(2, '0')}`
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `ghost-drive-backup-${stamp}.json`
  anchor.click()
  URL.revokeObjectURL(url)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function parsePoints(value: unknown): TrackPoint[] | null {
  if (!Array.isArray(value) || value.length < 2) return null
  const points: TrackPoint[] = []
  for (const item of value) {
    if (
      !isRecord(item) ||
      !isFiniteNumber(item.lat) ||
      !isFiniteNumber(item.lng) ||
      !isFiniteNumber(item.elapsedSeconds)
    ) {
      return null
    }
    points.push({
      lat: item.lat,
      lng: item.lng,
      elapsedSeconds: item.elapsedSeconds,
      speedMps: isFiniteNumber(item.speedMps) ? item.speedMps : undefined,
      accuracyM: isFiniteNumber(item.accuracyM) ? item.accuracyM : undefined,
      recordedAt: isFiniteNumber(item.recordedAt) ? item.recordedAt : undefined,
    })
  }
  return points
}

function parseSession(value: unknown): DriveSession | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null
  if (typeof value.name !== 'string' || !value.name) return null
  const points = parsePoints(value.points)
  if (!points) return null
  return {
    id: value.id,
    name: value.name,
    shortName: typeof value.shortName === 'string' && value.shortName ? value.shortName : value.name,
    description: typeof value.description === 'string' ? value.description : undefined,
    source: 'recorded',
    createdAt:
      typeof value.createdAt === 'string' && value.createdAt
        ? value.createdAt
        : new Date().toISOString(),
    destinationName:
      typeof value.destinationName === 'string' ? value.destinationName : undefined,
    originName: typeof value.originName === 'string' ? value.originName : undefined,
    totalDurationSec: isFiniteNumber(value.totalDurationSec)
      ? value.totalDurationSec
      : points[points.length - 1].elapsedSeconds,
    totalDistanceM: isFiniteNumber(value.totalDistanceM)
      ? value.totalDistanceM
      : calculateTotalDistance(points),
    points,
  }
}

function parseDestination(value: unknown): Destination | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null
  if (typeof value.name !== 'string' || !value.name) return null
  if (!isFiniteNumber(value.lat) || !isFiniteNumber(value.lng)) return null
  return {
    id: value.id,
    name: value.name,
    lat: value.lat,
    lng: value.lng,
    createdAt:
      typeof value.createdAt === 'string' && value.createdAt
        ? value.createdAt
        : new Date().toISOString(),
  }
}

function parseDraft(value: unknown): RecordingDraft | null {
  if (value === null || value === undefined) return null
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.startedAt !== 'string') {
    throw new Error('バックアップ内の中断記録データが壊れています')
  }
  const points = parsePoints(value.points)
  if (!points) throw new Error('バックアップ内の中断記録データが壊れています')
  return {
    id: value.id,
    startedAt: value.startedAt,
    destinationName:
      typeof value.destinationName === 'string' ? value.destinationName : undefined,
    points,
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : value.startedAt,
  }
}

function parseSelection(value: unknown): BackupSelection {
  const record = isRecord(value) ? value : {}
  const pick = (key: string) =>
    typeof record[key] === 'string' && record[key] ? (record[key] as string) : null
  return {
    currentRouteId: pick('currentRouteId'),
    ghostRouteId: pick('ghostRouteId'),
    selectedDestinationId: pick('selectedDestinationId'),
  }
}

/**
 * バックアップJSONを検証して読む。形式が違う・壊れている場合は例外を投げ、
 * 一部だけ復元されることはない（全件検証してから復元する）。
 */
export function parseBackupText(text: string): GhostDriveBackup {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('JSONとして読み取れませんでした')
  }
  if (!isRecord(parsed) || parsed.app !== BACKUP_APP_ID) {
    throw new Error('ghost-driveのバックアップファイルではありません')
  }
  if (!Array.isArray(parsed.sessions) || !Array.isArray(parsed.destinations)) {
    throw new Error('バックアップの形式が正しくありません')
  }
  const sessions = parsed.sessions.map(parseSession)
  if (sessions.some((session) => session === null)) {
    throw new Error('バックアップ内のセッションデータが壊れています')
  }
  const destinations = parsed.destinations.map(parseDestination)
  if (destinations.some((destination) => destination === null)) {
    throw new Error('バックアップ内の目的地データが壊れています')
  }
  return {
    app: BACKUP_APP_ID,
    version: isFiniteNumber(parsed.version) ? parsed.version : BACKUP_VERSION,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
    sessions: sessions as DriveSession[],
    destinations: destinations as Destination[],
    selection: parseSelection(parsed.selection),
    recordingDraft: parseDraft(parsed.recordingDraft),
  }
}

export async function parseBackupFile(file: File): Promise<GhostDriveBackup> {
  return parseBackupText(await file.text())
}

function mergeById<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const byId = new Map(existing.map((item) => [item.id, item]))
  for (const item of incoming) byId.set(item.id, item)
  return [...byId.values()]
}

export async function restoreBackup(
  backup: GhostDriveBackup,
  mode: RestoreMode,
): Promise<RestoreResult> {
  const sessions =
    mode === 'replace'
      ? backup.sessions
      : mergeById(await listRecordedSessions(), backup.sessions)
  const destinations =
    mode === 'replace'
      ? backup.destinations
      : mergeById(await listDestinations(), backup.destinations)

  await replaceAllRecordedSessions(sessions)
  await replaceAllDestinations(destinations)

  const selectedDestinationId = destinations.some(
    (destination) => destination.id === backup.selection.selectedDestinationId,
  )
    ? backup.selection.selectedDestinationId
    : null
  saveSelectedDestinationId(selectedDestinationId)

  let restoredDraft = false
  if (backup.recordingDraft) {
    saveRecordingDraft(backup.recordingDraft)
    restoredDraft = true
  } else if (mode === 'replace') {
    clearRecordingDraft()
  }

  return {
    sessionCount: sessions.length,
    destinationCount: destinations.length,
    selection: { ...backup.selection, selectedDestinationId },
    restoredDraft,
  }
}
