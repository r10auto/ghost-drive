import type { DriveRoute, TrackPoint } from '../types/drive'

export function haversineMeters(a: TrackPoint, b: TrackPoint): number {
  const earthRadius = 6371000
  const lat1 = (a.lat * Math.PI) / 180
  const lat2 = (b.lat * Math.PI) / 180
  const deltaLat = ((b.lat - a.lat) * Math.PI) / 180
  const deltaLng = ((b.lng - a.lng) * Math.PI) / 180
  const h =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) ** 2
  return 2 * earthRadius * Math.asin(Math.sqrt(h))
}

function getPointAtElapsed(route: DriveRoute, elapsedSeconds: number): TrackPoint {
  const clamped = Math.max(0, Math.min(elapsedSeconds, route.totalDurationSec))
  const points = route.points

  if (clamped <= points[0].elapsedSeconds) return points[0]
  if (clamped >= points[points.length - 1].elapsedSeconds) {
    return points[points.length - 1]
  }

  for (let index = 1; index < points.length; index += 1) {
    const next = points[index]
    const previous = points[index - 1]
    if (clamped <= next.elapsedSeconds) {
      const segmentDuration = next.elapsedSeconds - previous.elapsedSeconds
      const ratio = segmentDuration === 0 ? 0 : (clamped - previous.elapsedSeconds) / segmentDuration
      return {
        lat: previous.lat + (next.lat - previous.lat) * ratio,
        lng: previous.lng + (next.lng - previous.lng) * ratio,
        elapsedSeconds: clamped,
      }
    }
  }

  return points[points.length - 1]
}

function getRouteLength(route: DriveRoute): number {
  let length = 0
  for (let index = 1; index < route.points.length; index += 1) {
    length += haversineMeters(route.points[index - 1], route.points[index])
  }
  return length
}

export function getRouteProgress(route: DriveRoute, elapsedSeconds: number): number {
  if (route.totalDurationSec <= 0) return 0
  return Math.max(0, Math.min(1, elapsedSeconds / route.totalDurationSec))
}

export function getPositionAtProgress(route: DriveRoute, progress: number): TrackPoint {
  const clampedProgress = Math.max(0, Math.min(1, progress))
  const totalLength = getRouteLength(route)
  const targetLength = totalLength * clampedProgress
  let travelled = 0

  for (let index = 1; index < route.points.length; index += 1) {
    const previous = route.points[index - 1]
    const next = route.points[index]
    const segmentLength = haversineMeters(previous, next)
    if (travelled + segmentLength >= targetLength) {
      const ratio = segmentLength === 0 ? 0 : (targetLength - travelled) / segmentLength
      const lat = previous.lat + (next.lat - previous.lat) * ratio
      const lng = previous.lng + (next.lng - previous.lng) * ratio
      return { lat, lng, elapsedSeconds: elapsedSecondsForProgress(route, clampedProgress) }
    }
    travelled += segmentLength
  }

  return route.points[route.points.length - 1]
}

export function elapsedSecondsForProgress(route: DriveRoute, progress: number): number {
  const clampedProgress = Math.max(0, Math.min(1, progress))
  const totalLength = getRouteLength(route)
  const targetLength = totalLength * clampedProgress
  let travelled = 0

  for (let index = 1; index < route.points.length; index += 1) {
    const previous = route.points[index - 1]
    const next = route.points[index]
    const segmentLength = haversineMeters(previous, next)
    if (travelled + segmentLength >= targetLength) {
      const ratio = segmentLength === 0 ? 0 : (targetLength - travelled) / segmentLength
      const elapsed =
        previous.elapsedSeconds +
        (next.elapsedSeconds - previous.elapsedSeconds) * ratio
      return elapsed
    }
    travelled += segmentLength
  }

  return route.totalDurationSec
}

export function calculateDelta(
  currentRoute: DriveRoute,
  ghostRoute: DriveRoute,
  elapsedSeconds: number,
): number {
  const currentProgress = getRouteProgress(currentRoute, elapsedSeconds)
  const ghostArrivalSeconds = elapsedSecondsForProgress(ghostRoute, currentProgress)
  return ghostArrivalSeconds - elapsedSeconds
}

export function getInterpolatedPosition(
  route: DriveRoute,
  elapsedSeconds: number,
): TrackPoint {
  return getPointAtElapsed(route, elapsedSeconds)
}

export function calculateTotalDistance(points: TrackPoint[]): number {
  let length = 0
  for (let index = 1; index < points.length; index += 1) {
    length += haversineMeters(points[index - 1], points[index])
  }
  return length
}
