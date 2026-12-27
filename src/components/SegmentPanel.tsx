import type { ArrivalEstimate } from '../logic/arrivalEstimate'
import {
  formatClockJa,
  formatDistanceJa,
  formatDurationJa,
  formatSignedDurationJa,
  formatSignedMinutesJa,
} from '../logic/format'
import type { SegmentTime } from '../logic/segmentTimes'

interface SegmentPanelProps {
  open: boolean
  segments: SegmentTime[]
  estimate: ArrivalEstimate | null
  isRecording: boolean
  onClose: () => void
}

const BASIS_LABEL: Record<ArrivalEstimate['basis'], string> = {
  recent: '直近120秒のペースから計算',
  ghost: '開始直後のためゴーストの残り時間から計算',
  average: '全体の平均ペースから計算',
}

/**
 * 区間タイムと到着予測の詳細パネル。
 * 差が正（自分の方が速い）区間は緑、負は赤で色分けする。
 */
export function SegmentPanel({
  open,
  segments,
  estimate,
  isRecording,
  onClose,
}: SegmentPanelProps) {
  if (!open) return null

  return (
    <div className="drawer-backdrop" role="dialog" aria-label="区間タイム">
      <div className="drawer">
        <div className="drawer-header">
          <h2>区間タイム</h2>
          <button type="button" onClick={onClose} aria-label="閉じる">
            ✕
          </button>
        </div>
        <p className="panel-note">
          目的地までの残り距離を4等分した区間ごとに、自分とゴーストの所要時間を比べます。
          差が緑ならその区間は自分の方が速く、赤なら遅かった区間です。
          {isRecording && '記録中は到達済みの区間だけ確定します。'}
        </p>
        <table className="segment-table">
          <thead>
            <tr>
              <th>区間</th>
              <th>自分</th>
              <th>ゴースト</th>
              <th>差</th>
            </tr>
          </thead>
          <tbody>
            {segments.map((segment) => {
              const diffClass =
                segment.diffSec === null
                  ? ''
                  : segment.diffSec > 2
                    ? 'segment-fast'
                    : segment.diffSec < -2
                      ? 'segment-slow'
                      : 'segment-even'
              return (
                <tr key={segment.index} className={diffClass}>
                  <td>
                    区間{segment.index}
                    <span className="segment-range">
                      残り{formatDistanceJa(segment.fromRemainingM)}〜
                      {formatDistanceJa(segment.toRemainingM)}
                    </span>
                  </td>
                  <td>
                    {segment.currentSec !== null
                      ? formatDurationJa(segment.currentSec)
                      : segment.state === 'current'
                        ? '進行中'
                        : '—'}
                  </td>
                  <td>
                    {segment.ghostSec !== null ? formatDurationJa(segment.ghostSec) : '—'}
                  </td>
                  <td className="segment-diff">
                    {segment.diffSec !== null
                      ? `${formatSignedDurationJa(segment.diffSec)}${
                          segment.diffSec > 2
                            ? ' 速い'
                            : segment.diffSec < -2
                              ? ' 遅い'
                              : ''
                        }`
                      : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <h3 className="panel-subtitle">到着予測</h3>
        {estimate ? (
          <p className="panel-note">
            到着予測 {formatClockJa(estimate.arrivalAtMs)}（残り約
            {formatDurationJa(estimate.remainingSec)}、ゴースト到着より
            {formatSignedMinutesJa(estimate.diffVsGhostSec)}
            {estimate.diffVsGhostSec >= 30
              ? '早い'
              : estimate.diffVsGhostSec <= -30
                ? '遅い'
                : ''}
            予測）。{BASIS_LABEL[estimate.basis]}。信号や渋滞で変動します。
          </p>
        ) : (
          <p className="panel-note">到着予測は計測中です。少し進むと表示されます。</p>
        )}
      </div>
    </div>
  )
}
