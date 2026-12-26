import type { DriveRoute } from '../types/drive'

interface PlaybackBarProps {
  isPlaying: boolean
  speed: 1 | 5 | 10 | 20
  routes: DriveRoute[]
  ghostRoute: DriveRoute
  onToggle: () => void
  onReset: () => void
  onSpeedChange: (speed: 1 | 5 | 10 | 20) => void
  onGhostRouteChange: (routeId: DriveRoute['id']) => void
}

export function PlaybackBar({
  isPlaying,
  speed,
  routes,
  ghostRoute,
  onToggle,
  onReset,
  onSpeedChange,
  onGhostRouteChange,
}: PlaybackBarProps) {
  return (
    <div className="playback-bar">
      <div className="transport">
        <button className="icon-button reset-button" type="button" onClick={onReset} aria-label="リセット">
          ↺
        </button>
        <button className="play-button" type="button" onClick={onToggle}>
          <span>{isPlaying ? 'Ⅱ' : '▶'}</span>
          {isPlaying ? '一時停止' : '再生'}
        </button>
      </div>
      <div className="route-controls">
        <div className="control-group">
          <span className="control-label">ゴースト</span>
          <div className="segment">
            {routes.map((route) => (
              <button
                key={route.id}
                type="button"
                className={ghostRoute.id === route.id ? 'active' : ''}
                onClick={() => onGhostRouteChange(route.id)}
              >
                {route.shortName}
              </button>
            ))}
          </div>
        </div>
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
      </div>
    </div>
  )
}
