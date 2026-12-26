import type { DriveSession } from '../types/drive'

export interface DriveSessionStorage {
  load(): DriveSession | null
  save(session: DriveSession): void
  clear(): void
}

export class LocalDriveSessionStorage implements DriveSessionStorage {
  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> =
      globalThis.localStorage,
    private readonly key = 'ghost-drive:session',
  ) {}

  load(): DriveSession | null {
    const serialized = this.storage.getItem(this.key)
    if (!serialized) return null

    try {
      return JSON.parse(serialized) as DriveSession
    } catch {
      this.clear()
      return null
    }
  }

  save(session: DriveSession): void {
    this.storage.setItem(this.key, JSON.stringify(session))
  }

  clear(): void {
    this.storage.removeItem(this.key)
  }
}
