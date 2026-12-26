import type { LatLng } from '../types/drive'

/** 2点間の大圏距離 (m) */
export function haversineMeters(a: LatLng, b: LatLng): number {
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

/** 各点までの累積距離 (m)。先頭は 0 */
export function cumulativeDistances(points: readonly LatLng[]): number[] {
  const distances = [0]
  for (let index = 1; index < points.length; index += 1) {
    distances.push(distances[index - 1] + haversineMeters(points[index - 1], points[index]))
  }
  return distances
}

export function calculateTotalDistance(points: readonly LatLng[]): number {
  if (points.length < 2) return 0
  const distances = cumulativeDistances(points)
  return distances[distances.length - 1]
}
