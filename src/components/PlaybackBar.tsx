import type { DriveRoute } from '../types/drive'

interface PlaybackBarProps {
  isPlaying: boolean
  speed: 1 | 5 | 10 | 20
  /** ゴースト（比較相手）の候補。実記録があればサンプルは含めない */
  routes: DriveRoute[]
  ghostRoute: DriveRoute
  /** 記録中は主役が「これから走るルート」なので、振り返り再生の操作は出さない */
  isRecording?: boolean
  /** 'auto' の間、記録中は現在地からゴースト候補を自動選択する */
  ghostMode?: 'auto' | 'manual'
  /** 記録中の手動ゴースト開始ボタン */
  onManualGhostStart?: () => void
  onToggle: () => void
  onReset: () => void
  onSpeedChange: (speed: 1 | 5 | 10 | 20) => void
  onGhostRouteChange: (routeId: string) => void
}

export function PlaybackBar({
  isPlaying,
  speed,
  routes,
  ghostRoute,
  isRecording = false,
  ghostMode = 'manual',
  onManualGhostStart,
  onToggle,
  onReset,
  onSpeedChange,
  onGhostRouteChange,
}: PlaybackBarProps) {
  // 選択中のゴーストが候補に無い場合（実記録追加後にサンプルが選択中のまま等）も
  // 現在の選択が見えるよう先頭に含める
  const ghostOptions = routes.some((route) => route.id === ghostRoute.id)
    ? routes
    : [ghostRoute, ...routes]
  return (
    <div className="playback-bar">
      {!isRecording && (
        <div className="transport">
          <span className="control-label">振り返り再生</span>
          <button className="icon-button reset-button" type="button" onClick={onReset} aria-label="リセット">
            ↺
          </button>
          <button className="play-button" type="button" onClick={onToggle}>
            <span>{isPlaying ? 'Ⅱ' : '▶'}</span>
            {isPlaying ? '一時停止' : '再生'}
          </button>
        </div>
      )}
      <div className="route-controls">
        <div className="control-group">
          <label className="control-label" htmlFor="ghost-select">
            ゴースト（比較相手）
          </label>
          <select
            id="ghost-select"
            className="ghost-select"
            aria-label="ゴースト（比較相手）"
            value={isRecording && ghostMode === 'auto' ? '__auto__' : ghostRoute.id}
            onChange={(event) => onGhostRouteChange(event.target.value)}
          >
            <option value="__auto__">自動（現在地から候補）</option>
            {ghostOptions.map((route) => (
              <option key={route.id} value={route.id}>
                {route.name}
              </option>
            ))}
          </select>
        </div>
        {isRecording && onManualGhostStart && (
          <div className="control-group">
            <span className="control-label">同期</span>
            <button type="button" className="ghost-start-button" onClick={onManualGhostStart}>
              ゴースト開始
            </button>
          </div>
        )}
        {!isRecording && (
          <div className="control-group">
            <span className="control-label">速度</span>
            <div className="segment">
              {([1, 5, 10, 20] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className={speed === option ? 'active' : ''}
                  onClick={() => onSpeedChange(option)}
                >
                  {option}x
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
