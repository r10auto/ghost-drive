import { useEffect, useState } from 'react'
import type { LatLng } from '../types/drive'

export type CurrentLocationStatus = 'loading' | 'available' | 'unavailable'

export interface CurrentLocation {
  status: CurrentLocationStatus
  /** 取得できた現在地。未取得・失敗時は null（現在地らしく見せない） */
  position: LatLng | null
  /** GPSの水平精度 (m) */
  accuracyM: number | null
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
  })

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setLocation({ status: 'unavailable', position: null, accuracyM: null })
      return
    }
    let hasFix = false
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        hasFix = true
        setLocation({
          status: 'available',
          position: { lat: position.coords.latitude, lng: position.coords.longitude },
          accuracyM: position.coords.accuracy,
        })
      },
      () => {
        // 一度取得できていれば一時的な失敗では表示を消さない
        if (!hasFix) {
          setLocation({ status: 'unavailable', position: null, accuracyM: null })
        }
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 10_000 },
    )
    return () => navigator.geolocation.clearWatch(watchId)
  }, [])

  return location
}
