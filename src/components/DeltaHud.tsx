import type { DriveRoute } from '../types/drive'
import type { ArrivalEstimate } from '../logic/arrivalEstimate'
import { formatClockJa, formatDurationJa, formatSignedMinutesJa } from '../logic/format'
import { getRouteProgress } from '../logic/ghostEngine'

interface DeltaHudProps {
  elapsedSeconds: number
  deltaSeconds: number
  currentRoute: DriveRoute
  ghostRoute: DriveRoute
  /** 到着予測。目的地未設定時は undefined（非表示）、計測中は null */
  arrivalEstimate?: ArrivalEstimate | null
  sample?: boolean
  /** 記録中なら主役は「記録中」、それ以外は過去同士の振り返り比較 */
  isRecording?: boolean
  /** 主ゴーストの経過時間（同期開始前は待機位置） */
  ghostElapsedSeconds?: number
  /** 自動候補ゴーストの一覧（先頭がベスト＝主ゴースト） */
  autoGhosts?: { id: string; name: string; waiting?: boolean }[]
  /** 追加の行（到着予測・区間結果など）をHUD下部に出す */
  children?: React.ReactNode
}

function formatTime(seconds: number) {
  const safeSeconds = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)
  const secs = safeSeconds % 60
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function formatDelta(seconds: number) {
  const absolute = Math.round(Math.abs(seconds))
  const minutes = Math.floor(absolute / 60)
  const secs = absolute % 60
  const value = minutes > 0 ? `+${minutes}m ${secs}s` : `+${secs}s`
  if (seconds < 0) return value.replace('+', '-')
  return seconds === 0 ? '±0s' : value
}

export function DeltaHud({
  elapsedSeconds,
  deltaSeconds,
  currentRoute,
  ghostRoute,
  arrivalEstimate,
  sample = false,
  isRecording = false,
  ghostElapsedSeconds,
  autoGhosts,
  children,
}: DeltaHudProps) {
  const currentLabel = isRecording ? '記録中' : `振り返り：${currentRoute.shortName}`
  const ghostLabel = `ゴースト：${ghostRoute.shortName}`
  const currentProgress = getRouteProgress(currentRoute, elapsedSeconds)
  const ghostProgress = getRouteProgress(ghostRoute, ghostElapsedSeconds ?? elapsedSeconds)

  return (
    <div className="hud">
      <div className="hud-comparison">
        {isRecording ? `記録中 vs ${ghostLabel}` : `${currentLabel} vs ${ghostLabel}`}
      </div>
      <div className="hud-top">
        <div className="elapsed">
          <span>経過時間</span>
          <strong>{formatTime(elapsedSeconds)}</strong>
        </div>
        <div className={`delta delta-${deltaSeconds >= 0 ? 'lead' : 'behind'}`}>
          <span>タイム差</span>
          <strong>{formatDelta(deltaSeconds)}</strong>
          <small>{deltaSeconds >= 0 ? 'リード' : '遅れ'}</small>
        </div>
      </div>
      <div className="progress-list">
        <div className="progress-row">
          <div className="progress-label">
            <span className="route-dot route-dot-current" />
            <span>{currentLabel}</span>
            {sample && <span className="hud-sample-badge">SAMPLE</span>}
            <b>{Math.round(currentProgress * 100)}%</b>
          </div>
          <div className="progress-track">
            <div className="progress-fill progress-current" style={{ width: `${currentProgress * 100}%` }} />
          </div>
        </div>
        <div className="progress-row">
          <div className="progress-label">
            <span className="route-dot route-dot-ghost" />
            <span>{ghostLabel}</span>
            <b>{Math.round(ghostProgress * 100)}%</b>
          </div>
          <div className="progress-track">
            <div className="progress-fill progress-ghost" style={{ width: `${ghostProgress * 100}%` }} />
          </div>
        </div>
      </div>
      {autoGhosts && autoGhosts.length > 0 && (
        <div className="auto-ghost-list" aria-label="自動ゴースト候補">
          <span>自動ゴースト（{autoGhosts.length}件）</span>
          {autoGhosts.map((ghost, index) => (
            <span key={ghost.id} className={index === 0 ? 'auto-ghost-best' : undefined}>
              {index === 0 ? 'ベスト：' : ''}
              {ghost.name}
              {ghost.waiting ? '（待機中）' : ''}
            </span>
          ))}
        </div>
      )}
      {children}
      {arrivalEstimate !== undefined && (
        <div className="arrival-estimate">
          {arrivalEstimate ? (
            <span>
              到着予測 {formatClockJa(arrivalEstimate.arrivalAtMs)}（残り約
              {formatDurationJa(arrivalEstimate.remainingSec)}・ゴーストより
              {formatSignedMinutesJa(arrivalEstimate.diffVsGhostSec)}）
            </span>
          ) : (
            <span>到着予測 計測中…</span>
          )}
        </div>
      )}
    </div>
  )
}
