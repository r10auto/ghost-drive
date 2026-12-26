import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { DriveRoute } from '../types/drive'
import { getInterpolatedPosition } from '../logic/ghostEngine'

interface MapViewProps {
  currentRoute: DriveRoute
  ghostRoute: DriveRoute
  elapsedSeconds: number
}

function markerIcon(className: string, label: string) {
  return L.divIcon({
    className: 'ghost-marker-shell',
    html: `<div class="ghost-marker ${className}"><span>${label}</span></div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  })
}

export function MapView({ currentRoute, ghostRoute, elapsedSeconds }: MapViewProps) {
  const mapElement = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const currentMarker = useRef<L.Marker | null>(null)
  const ghostMarker = useRef<L.Marker | null>(null)
  const currentPolyline = useRef<L.Polyline | null>(null)
  const ghostPolyline = useRef<L.Polyline | null>(null)

  // 地図の生成は一度だけ
  useEffect(() => {
    if (!mapElement.current || map.current) return
    map.current = L.map(mapElement.current, {
      zoomControl: false,
      attributionControl: false,
    })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map.current)
    L.control.zoom({ position: 'topleft' }).addTo(map.current)
  }, [])

  // 表示ルートが変わったら全体が見えるよう合わせる（記録中のライブルートでは動かさない）
  const fitKey = `${currentRoute.id}:${ghostRoute.id}`
  const lastFitKey = useRef('')
  useEffect(() => {
    if (!map.current || currentRoute.id === 'recording-live') return
    if (lastFitKey.current === fitKey) return
    lastFitKey.current = fitKey
    const coordinates = [
      ...currentRoute.points.map((point) => [point.lat, point.lng] as [number, number]),
      ...ghostRoute.points.map((point) => [point.lat, point.lng] as [number, number]),
    ]
    if (coordinates.length > 0) {
      map.current.fitBounds(L.latLngBounds(coordinates), { padding: [36, 36] })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey])

  useEffect(() => {
    if (!map.current) return

    if (currentPolyline.current) currentPolyline.current.remove()
    if (ghostPolyline.current) ghostPolyline.current.remove()

    const currentCoordinates = currentRoute.points.map(
      (point) => [point.lat, point.lng] as [number, number],
    )
    const ghostCoordinates = ghostRoute.points.map(
      (point) => [point.lat, point.lng] as [number, number],
    )

    currentPolyline.current = L.polyline(currentCoordinates, {
      color: '#4da3ff',
      weight: 7,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map.current)

    ghostPolyline.current = L.polyline(ghostCoordinates, {
      color: '#ff6b5f',
      weight: 5,
      opacity: 0.88,
      dashArray: '10 8',
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map.current)
  }, [currentRoute, ghostRoute])

  useEffect(() => {
    if (!map.current) return

    const currentPosition = getInterpolatedPosition(currentRoute, elapsedSeconds)
    const ghostPosition = getInterpolatedPosition(ghostRoute, elapsedSeconds)

    if (currentMarker.current) {
      currentMarker.current.setLatLng([currentPosition.lat, currentPosition.lng])
    } else {
      currentMarker.current = L.marker([currentPosition.lat, currentPosition.lng], {
        icon: markerIcon('marker-current', 'YOU'),
        zIndexOffset: 1000,
      }).addTo(map.current)
    }

    if (ghostMarker.current) {
      ghostMarker.current.setLatLng([ghostPosition.lat, ghostPosition.lng])
    } else {
      ghostMarker.current = L.marker([ghostPosition.lat, ghostPosition.lng], {
        icon: markerIcon('marker-ghost', 'GP'),
        zIndexOffset: 900,
      }).addTo(map.current)
    }
  }, [currentRoute, ghostRoute, elapsedSeconds])

  return <div ref={mapElement} className="map-view" aria-label="走行ルート地図" />
}
