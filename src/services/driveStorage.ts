import type { DriveSession } from '../types/drive'

const STORAGE_KEY = 'ghost-drive:sessions'

function readAll(): DriveSession[] {
  try {
    const serialized = globalThis.localStorage.getItem(STORAGE_KEY)
    if (!serialized) return []
    const parsed = JSON.parse(serialized) as unknown
    return Array.isArray(parsed) ? (parsed as DriveSession[]) : []
  } catch {
    return []
  }
}

function writeAll(sessions: DriveSession[]): void {
  globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions))
}

/**
 * 実走行セッションの永続化。将来 IndexedDB に差し替えられるよう
 * すべて async/await インターフェースにしている。
 */
export async function listRecordedSessions(): Promise<DriveSession[]> {
  return readAll().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function saveRecordedSession(session: DriveSession): Promise<void> {
  const sessions = readAll().filter((item) => item.id !== session.id)
  sessions.push(session)
  writeAll(sessions)
}

export async function deleteRecordedSession(id: string): Promise<void> {
  writeAll(readAll().filter((item) => item.id !== id))
}

export async function renameRecordedSession(id: string, name: string): Promise<void> {
  const sessions = readAll().map((item) =>
    item.id === id ? { ...item, name, shortName: name } : item,
  )
  writeAll(sessions)
}

export function downloadSessionJson(session: DriveSession): void {
  const blob = new Blob([JSON.stringify(session, null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${session.name}.json`
  anchor.click()
  URL.revokeObjectURL(url)
}

export async function importSessionJson(file: File): Promise<DriveSession> {
  const text = await file.text()
  const parsed = JSON.parse(text) as Partial<DriveSession>
  if (
    !parsed ||
    typeof parsed.name !== 'string' ||
    !Array.isArray(parsed.points) ||
    parsed.points.length < 2
  ) {
    throw new Error('セッションJSONの形式が正しくありません')
  }
  const session: DriveSession = {
    id: typeof parsed.id === 'string' && parsed.id ? parsed.id : crypto.randomUUID(),
    name: parsed.name,
    shortName: parsed.shortName ?? parsed.name,
    description: parsed.description,
    source: 'recorded',
    createdAt: parsed.createdAt ?? new Date().toISOString(),
    totalDurationSec: parsed.totalDurationSec ?? 0,
    totalDistanceM: parsed.totalDistanceM ?? 0,
    points: parsed.points,
  }
  await saveRecordedSession(session)
  return session
}

/** 全セッションを置き換える（バックアップ復元用） */
export async function replaceAllRecordedSessions(sessions: DriveSession[]): Promise<void> {
  writeAll(sessions)
}
