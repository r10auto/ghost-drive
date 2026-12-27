import type { DestinationStats, StatsBucket } from '../logic/destinationStats'
import { formatDistanceJa, formatDurationJa } from '../logic/format'

interface StatsPanelProps {
  open: boolean
  statsList: DestinationStats[]
  onClose: () => void
}

function BucketList({ title, buckets }: { title: string; buckets: StatsBucket[] }) {
  return (
    <div className="stats-buckets">
      <h4>{title}</h4>
      <ul>
        {buckets.map((bucket) => (
          <li key={bucket.label}>
            <span>{bucket.label}</span>
            <span>
              {bucket.averageSec !== null
                ? `平均${formatDurationJa(bucket.averageSec)}（${bucket.count}回）`
                : '—'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** 目的地ごとの履歴・統計パネル。モックは集計対象外（logic側で除外済み） */
export function StatsPanel({ open, statsList, onClose }: StatsPanelProps) {
  if (!open) return null

  return (
    <div className="drawer-backdrop" role="dialog" aria-label="目的地ごとの履歴・統計">
      <div className="drawer">
        <div className="drawer-header">
          <h2>目的地ごとの履歴・統計</h2>
          <button type="button" onClick={onClose} aria-label="閉じる">
            ✕
          </button>
        </div>
        <p className="panel-note">
          終点が目的地から500m以内の実走行セッションを集計しています（モックは対象外）。
          出発地が違う走行も含まれるため、平均距離も併記しています。
        </p>
        {statsList.length === 0 && (
          <p>保存済みの目的地はありません。「目的地設定」から目的地を登録してください。</p>
        )}
        {statsList.map((stats) => (
          <section key={stats.destination.id} className="stats-card">
            <h3>{stats.destination.name}</h3>
            {stats.count === 0 ? (
              <p>この目的地への記録はまだありません。</p>
            ) : (
              <>
                {stats.count < 3 && (
                  <p className="panel-note">
                    データが少ないため参考値です（{stats.count}回）。
                  </p>
                )}
                <ul className="stats-summary">
                  <li>回数: {stats.count}回</li>
                  <li>
                    平均所要時間:{' '}
                    {stats.averageSec !== null ? formatDurationJa(stats.averageSec) : '—'}
                  </li>
                  <li>
                    最速:{' '}
                    {stats.fastestSec !== null ? formatDurationJa(stats.fastestSec) : '—'}
                  </li>
                  <li>
                    直近:{' '}
                    {stats.latest
                      ? `${formatDurationJa(stats.latest.durationSec)}（${new Date(
                          stats.latest.startedAt,
                        ).toLocaleDateString('ja-JP')}）`
                      : '—'}
                  </li>
                  <li>
                    平均距離:{' '}
                    {stats.averageDistanceM !== null
                      ? formatDistanceJa(stats.averageDistanceM)
                      : '—'}
                  </li>
                </ul>
                <BucketList title="曜日別" buckets={stats.byWeekday} />
                <BucketList title="時間帯別" buckets={stats.byTimeBand} />
              </>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}
