import type { Destination } from '../types/drive'

const DESTINATIONS_KEY = 'ghost-drive:destinations'
const SELECTED_KEY = 'ghost-drive:selected-destination-id'

function readAll(): Destination[] {
  try {
    const serialized = globalThis.localStorage.getItem(DESTINATIONS_KEY)
    if (!serialized) return []
    const parsed = JSON.parse(serialized) as unknown
    return Array.isArray(parsed) ? (parsed as Destination[]) : []
  } catch {
    return []
  }
}

/** 目的地の永続化。セッション同様、将来の差し替えに備え async にしている */
export async function listDestinations(): Promise<Destination[]> {
  return readAll().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function saveDestination(destination: Destination): Promise<void> {
  const destinations = readAll().filter((item) => item.id !== destination.id)
  destinations.push(destination)
  globalThis.localStorage.setItem(DESTINATIONS_KEY, JSON.stringify(destinations))
}

export async function deleteDestination(id: string): Promise<void> {
  globalThis.localStorage.setItem(
    DESTINATIONS_KEY,
    JSON.stringify(readAll().filter((item) => item.id !== id)),
  )
  if (loadSelectedDestinationId() === id) saveSelectedDestinationId(null)
}

export function loadSelectedDestinationId(): string | null {
  try {
    return globalThis.localStorage.getItem(SELECTED_KEY)
  } catch {
    return null
  }
}

export function saveSelectedDestinationId(id: string | null): void {
  if (id) globalThis.localStorage.setItem(SELECTED_KEY, id)
  else globalThis.localStorage.removeItem(SELECTED_KEY)
}

/** 全目的地を置き換える（バックアップ復元用。選択中IDは呼び出し側で整合させる） */
export async function replaceAllDestinations(destinations: Destination[]): Promise<void> {
  globalThis.localStorage.setItem(DESTINATIONS_KEY, JSON.stringify(destinations))
}
