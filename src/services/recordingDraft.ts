import type { TrackPoint } from '../types/drive'

/**
 * 記録中セッションの下書き（自動保存）。
 *
 * 記録中にリロード・画面ロック・アプリ終了が起きても記録を失わないよう、
 * ポイント追加ごとに localStorage へ書き出す。停止・保存完了で削除し、
 * 起動時に残っていれば「中断した記録」として復旧/破棄を選べる。
 *
 * visibilitychange / pagehide でも即時保存するため、ここは同期APIにする。
 */

const DRAFT_KEY = 'ghost-drive:recording-draft'

export interface RecordingDraft {
  /** 復旧時にセッションIDとして使う */
  id: string
  /** 記録開始時刻 (ISO文字列) */
  startedAt: string
  /** 記録開始時点で選択されていた目的地名（自動名用） */
  destinationName?: string
  points: TrackPoint[]
  /** 最終自動保存時刻 (ISO文字列) */
  updatedAt: string
}

export function saveRecordingDraft(draft: RecordingDraft): void {
  try {
    globalThis.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // 容量不足などは無視する（記録自体はメモリ上で継続する）
  }
}

/** 下書きを読む。壊れている・点が足りない（2点未満）場合は null */
export function loadRecordingDraft(): RecordingDraft | null {
  try {
    const serialized = globalThis.localStorage.getItem(DRAFT_KEY)
    if (!serialized) return null
    const parsed = JSON.parse(serialized) as Partial<RecordingDraft>
    if (
      typeof parsed.id !== 'string' ||
      typeof parsed.startedAt !== 'string' ||
      !Array.isArray(parsed.points) ||
      parsed.points.length < 2
    ) {
      return null
    }
    return {
      id: parsed.id,
      startedAt: parsed.startedAt,
      destinationName:
        typeof parsed.destinationName === 'string' ? parsed.destinationName : undefined,
      points: parsed.points,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : parsed.startedAt,
    }
  } catch {
    return null
  }
}

export function clearRecordingDraft(): void {
  try {
    globalThis.localStorage.removeItem(DRAFT_KEY)
  } catch {
    // 無視
  }
}
