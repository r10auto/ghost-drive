import type { Destination, DriveSession } from '../types/drive'
import { GHOST_CANDIDATE_RADIUS_M, isGhostCandidate } from '../logic/destination'

interface SessionDrawerProps {
  open: boolean
  sessions: DriveSession[]
  currentRouteId: string
  ghostRouteId: string
  onClose: () => void
  onSelectCurrent: (id: string) => void
  onSelectGhost: (id: string) => void
  onDelete: (session: DriveSession) => void
  onRename: (session: DriveSession) => void
  onDownload: (session: DriveSession) => void
  onImport: (file: File) => void
  onImportGpx: (file: File) => void
  destination?: Destination | null
}

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const secs = Math.round(seconds % 60)
  return minutes > 0 ? `${minutes}分${secs}秒` : `${secs}秒`
}

function formatDistance(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)}km` : `${Math.round(meters)}m`
}

export function SessionDrawer({
  open,
  sessions,
  currentRouteId,
  ghostRouteId,
  onClose,
  onSelectCurrent,
  onSelectGhost,
  onDelete,
  onRename,
  onDownload,
  onImport,
  onImportGpx,
  destination,
}: SessionDrawerProps) {
  if (!open) return null

  return (
    <div className="drawer-backdrop" role="dialog" aria-label="保存済みセッション一覧">
      <div className="drawer">
        <div className="drawer-header">
          <h2>セッション一覧</h2>
          <button type="button" onClick={onClose} aria-label="閉じる">
            ✕
          </button>
        </div>
        <p className="drawer-note">
          ゴーストは「これから走るルート」以外の比較相手です。記録していないときは、
          振り返りとして過去の2セッション同士も比較できます。
        </p>
        <label className="import-button">
          JSONをインポート
          <input
            type="file"
            accept="application/json"
            aria-label="JSONをインポート"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) onImport(file)
              event.target.value = ''
            }}
          />
        </label>
        <label className="import-button">
          GPXをインポート
          {/* acceptを指定しない。iOSは.gpxを既知の形式として認識せず、
              acceptがあるとファイル選択画面でグレーアウトして選べなくなる。
              GPX以外を選んだ場合はパースエラーで弾かれる */}
          <input
            type="file"
            aria-label="GPXをインポート"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) onImportGpx(file)
              event.target.value = ''
            }}
          />
        </label>
        <ul className="session-list">
          {sessions.map((session) => (
            <li key={session.id} className="session-item">
              <div className="session-meta">
                <strong>{session.name}</strong>
                <span className={`source-badge source-${session.source}`}>
                  {session.source === 'mock' ? 'サンプル' : '実走行'}
                </span>
                {destination &&
                  (isGhostCandidate(session, destination) ? (
                    <span className="source-badge source-candidate">ゴースト候補</span>
                  ) : (
                    <span className="source-badge source-mismatch">目的地が違います</span>
                  ))}
              </div>
              <div className="session-detail">
                {new Date(session.createdAt).toLocaleString('ja-JP')}・
                {formatDistance(session.totalDistanceM)}・
                {formatDuration(session.totalDurationSec)}
              </div>
              <div className="session-actions">
                <button
                  type="button"
                  className={currentRouteId === session.id ? 'active-current' : ''}
                  onClick={() => onSelectCurrent(session.id)}
                >
                  振り返り再生（青）に設定
                </button>
                <button
                  type="button"
                  className={ghostRouteId === session.id ? 'active-ghost' : ''}
                  disabled={!!destination && !isGhostCandidate(session, destination)}
                  title={
                    destination && !isGhostCandidate(session, destination)
                      ? `終点が目的地から${GHOST_CANDIDATE_RADIUS_M}m以上離れているため比較できません`
                      : undefined
                  }
                  onClick={() => onSelectGhost(session.id)}
                >
                  ゴースト（比較相手）に設定
                </button>
                <button type="button" onClick={() => onDownload(session)}>
                  JSONダウンロード
                </button>
                {session.source === 'recorded' && (
                  <>
                    <button type="button" onClick={() => onRename(session)}>
                      名前変更
                    </button>
                    <button type="button" onClick={() => onDelete(session)}>
                      削除
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
