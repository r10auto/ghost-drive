import type { RecordingDraft } from '../services/recordingDraft'

interface RecoveryBannerProps {
  draft: RecordingDraft
  onRecover: () => void
  onDiscard: () => void
}

/** 起動時に中断した記録（下書き）が残っていた場合の復旧/破棄の提示 */
export function RecoveryBanner({ draft, onRecover, onDiscard }: RecoveryBannerProps) {
  const startedAt = new Date(draft.startedAt).toLocaleString('ja-JP')
  return (
    <div className="recovery-banner" role="alertdialog" aria-label="中断した記録の復旧">
      <p>
        中断した記録があります（{startedAt}開始・{draft.points.length}点
        {draft.destinationName ? `・目的地: ${draft.destinationName}` : ''}）。
        復旧しますか？
      </p>
      <div className="recovery-actions">
        <button type="button" className="recovery-recover" onClick={onRecover}>
          復旧する
        </button>
        <button type="button" onClick={onDiscard}>
          破棄する
        </button>
      </div>
    </div>
  )
}
