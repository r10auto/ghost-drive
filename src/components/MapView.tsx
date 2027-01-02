import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Destination, DriveRoute, LatLng } from '../types/drive'
import { getHeadingAtElapsed, getInterpolatedPosition } from '../logic/ghostEngine'

export interface ExtraGhost {
  route: DriveRoute
  elapsedSeconds: number
}

interface MapViewProps {
  currentRoute: DriveRoute
  ghostRoute: DriveRoute
  /** 主ゴーストの経過時間（同期開始前は待機位置）。未指定なら elapsedSeconds */
  ghostElapsedSeconds?: number
  /** 自動候補のうち主ゴースト以外のゴースト（薄く表示） */
  extraGhosts?: ExtraGhost[]
  elapsedSeconds: number
  destination?: Destination | null
  /** 取得できた現在地。null の間は現在地マーカーを出さない */
  currentLocation?: LatLng | null
  /** 現在地の水平精度 (m) */
  currentLocationAccuracyM?: number | null
  /** 現在地の進行方向（度）。判定できない間は null */
  currentLocationHeadingDegrees?: number | null
  /** 記録中は記録軌跡（YOU）と重なるため現在地マーカーを隠す */
  isRecording?: boolean
  /** true の間、地図タップで目的地を指定できる */
  pickingDestination?: boolean
  onMapClick?: (point: LatLng) => void
  /** 'heading' の間、進行方向が上になるよう地図を回転する */
  orientation?: 'north' | 'heading'
  /** ヘディングアップ時の進行方向（度、北=0・東=90） */
  headingDegrees?: number
  /** 値が変わるたびに現在地へ地図中心を移動する */
  centerRequest?: number
  /** true の間、followPosition の移動に合わせて地図がスクロールする */
  follow?: boolean
  /** 追従対象の位置（記録中は記録中の最新点、それ以外は現在地） */
  followPosition?: LatLng | null
  /** ユーザーが地図を手動ドラッグしたときに呼ばれる（追従解除用） */
  onManualMove?: () => void
}

/**
 * カーナビの自車マーク風の矢じり型マーカー（頂点4つの凹四角形）。
 * 先頭の頂点がアイコンの中心＝正確な位置を指し、左右後方の頂点と
 * 後方中央で内側にへこんだ頂点が本体を作る。本体は進行方向の
 * 後ろ側に伸びる。ラベルは先頭の後ろに置き、位置そのものと
 * 誤認されないようにする。
 */
function arrowMarkerIcon(className: string, label: string, headingDegrees: number, mapBearing = 0) {
  const labelOffset = labelOffsetBehind(headingDegrees)
  return L.divIcon({
    className: 'ghost-marker-shell',
    html:
      `<div class="nav-marker ${className}">` +
      `<svg class="nav-arrow" viewBox="0 0 48 48" aria-hidden="true" style="transform: rotate(${headingDegrees}deg)">` +
      `<polygon points="24,24 10,46 24,38 38,46" /></svg>` +
      `<span class="nav-label" style="transform: translate(-50%, -50%) translate(${labelOffset.x}px, ${labelOffset.y}px) rotate(${mapBearing}deg)">${label}</span>` +
      `</div>`,
    iconSize: [48, 48],
    iconAnchor: [24, 24],
  })
}

/** ラベルを矢じりの先頭の後ろ側（進行方向の反対）に置くためのオフセット */
function labelOffsetBehind(headingDegrees: number) {
  const radians = (headingDegrees * Math.PI) / 180
  return { x: -Math.sin(radians) * 27, y: Math.cos(radians) * 27 }
}

/** 既存マーカーの矢じりとラベルを、アイコンを作り直さずに向きだけ更新する */
function updateArrowHeading(marker: L.Marker, headingDegrees: number, mapBearing = 0) {
  const element = marker.getElement()
  if (!element) return
  const arrow = element.querySelector<SVGElement>('.nav-arrow')
  if (arrow) arrow.style.transform = `rotate(${headingDegrees}deg)`
  const label = element.querySelector<HTMLElement>('.nav-label')
  if (label) {
    const offset = labelOffsetBehind(headingDegrees)
    label.style.transform = `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${mapBearing}deg)`
  }
}

/** 目的地マーカー。ピンの先端（下端中央）が目的地の位置を指す */
function destinationIcon(mapBearing = 0) {
  return L.divIcon({
    className: 'ghost-marker-shell',
    html: `<div class="destination-marker"><span style="transform: rotate(${mapBearing}deg)">GOAL</span></div>`,
    iconSize: [40, 48],
    iconAnchor: [20, 48],
  })
}

export function MapView({ currentRoute, ghostRoute, ghostElapsedSeconds, extraGhosts = [], elapsedSeconds, destination, currentLocation, currentLocationAccuracyM, currentLocationHeadingDegrees, isRecording, pickingDestination, onMapClick, orientation = 'north', headingDegrees = 0, centerRequest = 0, follow = false, followPosition = null, onManualMove }: MapViewProps) {
  const mapElement = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const currentMarker = useRef<L.Marker | null>(null)
  const ghostMarker = useRef<L.Marker | null>(null)
  const currentPolyline = useRef<L.Polyline | null>(null)
  const ghostPolyline = useRef<L.Polyline | null>(null)
  const extraPolylines = useRef<L.Polyline[]>([])
  const extraMarkers = useRef<L.Marker[]>([])
  const extraHeadings = useRef<Map<string, number>>(new Map())
  const destinationMarker = useRef<L.Marker | null>(null)
  const currentLocationMarker = useRef<L.Marker | null>(null)
  const currentLocationCircle = useRef<L.Circle | null>(null)
  const centeredOnCurrentLocation = useRef(false)
  // 方向が定まらない間（停止中など）は直前の向きを維持する
  const currentHeading = useRef(0)
  const ghostHeading = useRef(0)
  const locationHeading = useRef(0)
  const clickHandler = useRef(onMapClick)
  clickHandler.current = onMapClick
  const picking = useRef(pickingDestination)
  picking.current = pickingDestination
  const manualMoveHandler = useRef(onManualMove)
  manualMoveHandler.current = onManualMove
  const following = useRef(follow)
  following.current = follow
  // ヘディングアップ時の地図回転角。連続角で保持し、359度→0度で大きく逆回転しないようにする
  const mapBearingRef = useRef(0)
  const targetBearing = orientation === 'heading' ? headingDegrees : 0
  const bearingDelta = ((targetBearing - mapBearingRef.current + 540) % 360) - 180
  mapBearingRef.current += bearingDelta
  const mapBearing = mapBearingRef.current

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
    // 手動ドラッグしたら追従を解除する（プログラムによるsetViewでは発火しない）
    map.current.on('dragstart', () => {
      if (following.current) manualMoveHandler.current?.()
    })
    map.current.on('click', (event: L.LeafletMouseEvent) => {
      if (picking.current) {
        clickHandler.current?.({ lat: event.latlng.lat, lng: event.latlng.lng })
      }
    })
  }, [])

  // 表示ルートが変わったら全体が見えるよう合わせる（記録中のライブルートでは動かさない）
  const fitKey = `${currentRoute.id}:${ghostRoute.id}`
  const lastFitKey = useRef('')
  useEffect(() => {
    if (!map.current || currentRoute.id === 'recording-live' || following.current) return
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
    extraPolylines.current.forEach((line) => line.remove())
    extraPolylines.current = extraGhosts.map((extra) =>
      L.polyline(
        extra.route.points.map((point) => [point.lat, point.lng] as [number, number]),
        {
          color: '#ff6b5f',
          weight: 3,
          opacity: 0.35,
          dashArray: '4 8',
          lineCap: 'round',
          lineJoin: 'round',
        },
      ).addTo(map.current as L.Map),
    )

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
  }, [currentRoute, ghostRoute, extraGhosts])

  useEffect(() => {
    if (!map.current) return

    const currentPosition = getInterpolatedPosition(currentRoute, elapsedSeconds)
    const ghostElapsed = ghostElapsedSeconds ?? elapsedSeconds
    const ghostPosition = getInterpolatedPosition(ghostRoute, ghostElapsed)
    currentHeading.current =
      getHeadingAtElapsed(currentRoute, elapsedSeconds) ?? currentHeading.current
    ghostHeading.current =
      getHeadingAtElapsed(ghostRoute, ghostElapsed) ?? ghostHeading.current

    if (currentMarker.current) {
      currentMarker.current.setLatLng([currentPosition.lat, currentPosition.lng])
      updateArrowHeading(currentMarker.current, currentHeading.current, mapBearing)
    } else {
      currentMarker.current = L.marker([currentPosition.lat, currentPosition.lng], {
        icon: arrowMarkerIcon('marker-current', 'YOU', currentHeading.current, mapBearing),
        title: 'YOU（矢じりの先頭が現在位置）',
        zIndexOffset: 1000,
      }).addTo(map.current)
    }

    if (ghostMarker.current) {
      ghostMarker.current.setLatLng([ghostPosition.lat, ghostPosition.lng])
      updateArrowHeading(ghostMarker.current, ghostHeading.current, mapBearing)
    } else {
      ghostMarker.current = L.marker([ghostPosition.lat, ghostPosition.lng], {
        icon: arrowMarkerIcon('marker-ghost', 'GP', ghostHeading.current, mapBearing),
        title: 'GP（矢じりの先頭がゴーストの位置）',
        zIndexOffset: 900,
      }).addTo(map.current)
    }
    // 追加ゴーストのマーカー（薄いGP）。候補が変わったら作り直す
    extraMarkers.current.forEach((marker) => marker.remove())
    extraMarkers.current = extraGhosts.map((extra) => {
      const position = getInterpolatedPosition(extra.route, extra.elapsedSeconds)
      const heading =
        getHeadingAtElapsed(extra.route, extra.elapsedSeconds) ??
        extraHeadings.current.get(extra.route.id) ??
        0
      extraHeadings.current.set(extra.route.id, heading)
      return L.marker([position.lat, position.lng], {
        icon: arrowMarkerIcon('marker-ghost marker-ghost-extra', 'GP', heading, mapBearing),
        title: `GP（${extra.route.name}）`,
        opacity: 0.55,
        zIndexOffset: 800,
      }).addTo(map.current as L.Map)
    })
  }, [currentRoute, ghostRoute, ghostElapsedSeconds, extraGhosts, elapsedSeconds, mapBearing])

  // 現在地マーカーと精度円。初回取得時だけ地図中心を現在地に合わせる
  // （その後の移動や再生で地図が勝手に動かないようにする）
  useEffect(() => {
    if (!map.current) return
    if (!currentLocation || isRecording) {
      currentLocationMarker.current?.remove()
      currentLocationMarker.current = null
      currentLocationCircle.current?.remove()
      currentLocationCircle.current = null
      return
    }
    const latLng: [number, number] = [currentLocation.lat, currentLocation.lng]
    // YOUと同じ矢じりマーク。先頭が現在地を指し、進行方向を向く（不明な間は直前の向き）
    locationHeading.current = currentLocationHeadingDegrees ?? locationHeading.current
    if (currentLocationMarker.current) {
      currentLocationMarker.current.setLatLng(latLng)
      updateArrowHeading(currentLocationMarker.current, locationHeading.current, mapBearing)
    } else {
      currentLocationMarker.current = L.marker(latLng, {
        icon: arrowMarkerIcon('marker-location', '現在地', locationHeading.current, mapBearing),
        title: '現在地（矢じりの先頭が現在地）',
        zIndexOffset: 1200,
      }).addTo(map.current)
    }
    if (currentLocationAccuracyM) {
      if (currentLocationCircle.current) {
        currentLocationCircle.current.setLatLng(latLng)
        currentLocationCircle.current.setRadius(currentLocationAccuracyM)
      } else {
        currentLocationCircle.current = L.circle(latLng, {
          radius: currentLocationAccuracyM,
          color: '#64e3a4',
          weight: 1,
          fillColor: '#64e3a4',
          fillOpacity: 0.15,
        }).addTo(map.current)
      }
    }
    if (!centeredOnCurrentLocation.current) {
      centeredOnCurrentLocation.current = true
      map.current.setView(latLng, Math.max(map.current.getZoom() || 0, 15))
    }
  }, [currentLocation, currentLocationAccuracyM, currentLocationHeadingDegrees, isRecording, mapBearing])

  useEffect(() => {
    if (!map.current) return
    if (destinationMarker.current) {
      destinationMarker.current.remove()
      destinationMarker.current = null
    }
    if (destination) {
      destinationMarker.current = L.marker([destination.lat, destination.lng], {
        icon: destinationIcon(mapBearing),
        zIndexOffset: 1100,
      }).addTo(map.current)
    }
  }, [destination, mapBearing])

  // 追従: 現在地（記録中は最新点）の移動に合わせて地図をスクロールする
  const wasFollowing = useRef(false)
  useEffect(() => {
    if (!map.current) return
    if (follow && followPosition) {
      const zoom = wasFollowing.current
        ? map.current.getZoom() || 15
        : Math.max(map.current.getZoom() || 0, 15)
      map.current.setView([followPosition.lat, followPosition.lng], zoom, { animate: false })
    }
    wasFollowing.current = follow
  }, [follow, followPosition])

  // 現在地ボタン: 押されるたびに現在地へ中心を移動する
  const lastCenterRequest = useRef(0)
  useEffect(() => {
    if (!map.current || centerRequest === 0 || centerRequest === lastCenterRequest.current) return
    lastCenterRequest.current = centerRequest
    if (currentLocation) {
      map.current.setView([currentLocation.lat, currentLocation.lng], Math.max(map.current.getZoom() || 0, 15))
    }
    // currentLocation はボタン押下時点の値を使えばよい
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centerRequest])

  return (
    <div className="map-viewport" aria-label="走行ルート地図">
      <div
        ref={mapElement}
        className="map-view"
        style={{ transform: `rotate(${-mapBearing}deg)` }}
      />
    </div>
  )
}
