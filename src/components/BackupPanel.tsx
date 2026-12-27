import { useState } from 'react'
import {
  parseBackupFile,
  type GhostDriveBackup,
  type RestoreMode,
} from '../services/backup'

interface BackupPanelProps {
  open: boolean
  /** 現在のデータ件数（表示用） */
  sessionCount: number
  destinationCount: number
  isRecording: boolean
  onClose: () => void
  onExport: () => void
  onRestore: (backup: GhostDriveBackup, mode: RestoreMode) => void
}

/**
 * 全データのバックアップ書き出し / 復元パネル。
 * 復元は「ファイル選択 → 内容確認 → モード選択 → 確認ダイアログ」の
 * 段階を踏み、誤操作で既存データが消えないようにする。
 */
export function BackupPanel({
  open,
  sessionCount,
  destinationCount,
  isRecording,
  onClose,
  onExport,
  onRestore,
}: BackupPanelProps) {
  const [pending, setPending] = useState<GhostDriveBackup | null>(null)
  const [mode, setMode] = useState<RestoreMode>('merge')
  const [error, setError] = useState('')
  if (!open) return null

  const handleFile = async (file: File) => {
    setError('')
    setPending(null)
    try {
      setPending(await parseBackupFile(file))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '読み込みに失敗しました')
    }
  }

  const confirmRestore = () => {
    if (!pending) return
    const modeLabel =
      mode === 'merge'
        ? 'マージ（既存データは保持し、同じIDは上書き）'
        : '置換（既存のセッション・目的地をすべて削除して置き換え）'
    const ok = window.confirm(
      `バックアップを復元しますか？\n` +
        `セッション${pending.sessions.length}件・目的地${pending.destinations.length}件を${modeLabel}で取り込みます。`,
    )
    if (!ok) return
    onRestore(pending, mode)
    setPending(null)
  }

  return (
    <div className="drawer-backdrop" role="dialog" aria-label="バックアップと復元">
      <div className="drawer">
        <div className="drawer-header">
          <h2>バックアップと復元</h2>
          <button type="button" onClick={onClose} aria-label="閉じる">
            ✕
          </button>
        </div>
        <p className="panel-note">
          実走行セッション・目的地・選択状態・中断記録の下書きを1つのJSONファイルに
          書き出します（モックは対象外）。ファイルをクラウドストレージ等に置いて
          別端末で読み込めば、端末間の移行ができます。本格的な自動クラウド同期は
          未実装で、方式検討は docs/cloud-sync.md にまとめています。
        </p>
        <p>
          現在のデータ: セッション{sessionCount}件・目的地{destinationCount}件
        </p>
        <button type="button" className="panel-primary-button" onClick={onExport}>
          バックアップを書き出す
        </button>

        <h3 className="panel-subtitle">バックアップから復元</h3>
        {isRecording ? (
          <p className="panel-note">記録中は復元できません。記録を停止してから行ってください。</p>
        ) : (
          <>
            <label className="import-button">
              バックアップJSONを読み込む
              <input
                type="file"
                accept="application/json"
                aria-label="バックアップJSONを読み込む"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void handleFile(file)
                  event.target.value = ''
                }}
              />
            </label>
            {error && (
              <p className="warning-message" role="alert">
                {error}
              </p>
            )}
            {pending && (
              <div className="backup-pending">
                <p>
                  読み込んだバックアップ: セッション{pending.sessions.length}件・目的地
                  {pending.destinations.length}件
                  {pending.exportedAt &&
                    `（書き出し: ${new Date(pending.exportedAt).toLocaleString('ja-JP')}）`}
                </p>
                <label className="backup-mode">
                  <input
                    type="radio"
                    name="restore-mode"
                    checked={mode === 'merge'}
                    onChange={() => setMode('merge')}
                  />
                  マージする（既存データは保持し、同じIDは上書き）
                </label>
                <label className="backup-mode">
                  <input
                    type="radio"
                    name="restore-mode"
                    checked={mode === 'replace'}
                    onChange={() => setMode('replace')}
                  />
                  置換する（既存のセッション・目的地をすべて削除して置き換え）
                </label>
                <button
                  type="button"
                  className="panel-primary-button"
                  onClick={confirmRestore}
                >
                  復元する
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
