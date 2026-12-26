import { useState } from 'react'
import type { Destination, LatLng } from '../types/drive'

interface DestinationPanelProps {
  open: boolean
  destinations: Destination[]
  selectedId: string | null
  /** 地図タップで指定された未保存の地点 */
  pendingPoint: LatLng | null
  onClose: () => void
  onSavePending: (name: string) => void
  onSelect: (id: string | null) => void
  onDelete: (destination: Destination) => void
}

export function DestinationPanel({
  open,
  destinations,
  selectedId,
  pendingPoint,
  onClose,
  onSavePending,
  onSelect,
  onDelete,
}: DestinationPanelProps) {
  const [name, setName] = useState('')
  if (!open) return null

  return (
    <div className="drawer-backdrop" role="dialog" aria-label="目的地一覧">
      <div className="drawer">
        <div className="drawer-header">
          <h2>目的地</h2>
          <button type="button" onClick={onClose} aria-label="閉じる">
            ✕
          </button>
        </div>
        {pendingPoint && (
          <div className="destination-pending">
            <p>
              地図で指定した地点（{pendingPoint.lat.toFixed(5)},{' '}
              {pendingPoint.lng.toFixed(5)}）を保存します
            </p>
            <label>
              目的地の名前
              <input
                type="text"
                value={name}
                placeholder="例: 自宅"
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                onSavePending(name.trim() || '目的地')
                setName('')
              }}
            >
              目的地を保存
            </button>
          </div>
        )}
        <ul className="session-list">
          {destinations.map((destination) => (
            <li key={destination.id} className="session-item">
              <div className="session-meta">
                <strong>{destination.name}</strong>
                {selectedId === destination.id && (
                  <span className="source-badge source-recorded">選択中</span>
                )}
              </div>
              <div className="session-detail">
                {destination.lat.toFixed(5)}, {destination.lng.toFixed(5)}
              </div>
              <div className="session-actions">
                <button type="button" onClick={() => onSelect(destination.id)}>
                  この目的地を使う
                </button>
                <button type="button" onClick={() => onDelete(destination)}>
                  削除
                </button>
              </div>
            </li>
          ))}
        </ul>
        {destinations.length === 0 && !pendingPoint && (
          <p>保存済みの目的地はありません。「目的地設定」を押して地図をタップしてください。</p>
        )}
        {selectedId && (
          <button type="button" onClick={() => onSelect(null)}>
            目的地の選択を解除
          </button>
        )}
      </div>
    </div>
  )
}
