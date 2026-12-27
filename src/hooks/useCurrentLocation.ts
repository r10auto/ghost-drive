import { useEffect, useState } from 'react'
import type { LatLng } from '../types/drive'
import { bearingDegrees, haversineMeters } from '../logic/geo'

export type CurrentLocationStatus = 'loading' | 'available' | 'unavailable'

export interface CurrentLocation {
  status: CurrentLocationStatus
  /** 取得できた現在地。未取得・失敗時は null（現在地らしく見せない） */
  position: LatLng | null
  /** GPSの水平精度 (m) */
  accuracyM: number | null
  /** 進行方向（度、北=0・東=90）。判定できない間は null */
  headingDegrees: number | null
}

/**
 * 起動時から現在地を監視する。
 * 許可が得られない・取得に失敗した場合は status='unavailable' とし、
 * 呼び出し側でその旨を明示してフォールバック表示にする。
 */
export function useCurrentLocation(): CurrentLocation {
  const [location, setLocation] = useState<CurrentLocation>({
    status: 'loading',
    position: null,
    accuracyM: null,
    headingDegrees: null,
  })

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setLocation({ status: 'unavailable', position: null, accuracyM: null, headingDegrees: null })
      return
    }
    let hasFix = false
    let previous: LatLng | null = null
    let lastHeading: number | null = null
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        hasFix = true
        const current = { lat: position.coords.latitude, lng: position.coords.longitude }
        // GPSのheadingが取れればそれを、なければ移動方向から求める。
        // 停止中・微小移動では直前の向きを維持する
        const gpsHeading = position.coords.heading
        if (gpsHeading !== null && Number.isFinite(gpsHeading) && (position.coords.speed ?? 0) > 0.5) {
          lastHeading = gpsHeading
        } else if (previous && haversineMeters(previous, current) >= 10) {
          lastHeading = bearingDegrees(previous, current)
        }
        if (!previous || haversineMeters(previous, current) >= 10) {
          previous = current
        }
        setLocation({
          status: 'available',
          position: current,
          accuracyM: position.coords.accuracy,
          headingDegrees: lastHeading,
        })
      },
      () => {
        // 一度取得できていれば一時的な失敗では表示を消さない
        if (!hasFix) {
          setLocation({ status: 'unavailable', position: null, accuracyM: null, headingDegrees: null })
        }
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 10_000 },
    )
    return () => navigator.geolocation.clearWatch(watchId)
  }, [])

  return location
}
