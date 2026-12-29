import type { DriveRoute, TrackPoint } from '../types/drive'
import { calculateTotalDistance } from '../logic/geo'

type Coordinate = readonly [number, number]

function makeRoute(
  id: string,
  name: string,
  shortName: string,
  description: string,
  totalDurationSec: number,
  coordinates: readonly Coordinate[],
): DriveRoute {
  const points: TrackPoint[] = coordinates.map(([lat, lng], index) => ({
    lat,
    lng,
    elapsedSeconds: (totalDurationSec * index) / (coordinates.length - 1),
  }))

  return {
    id,
    name,
    shortName,
    description,
    source: 'mock',
    createdAt: '2026-01-01T00:00:00.000Z',
    totalDurationSec,
    totalDistanceM: calculateTotalDistance(points),
    points,
  }
}

const routeACoordinates: readonly Coordinate[] = [
  [35.32743, 139.34871],
  [35.32750, 139.35110],
  [35.32758, 139.35420],
  [35.32766, 139.35710],
  [35.32782, 139.36020],
  [35.32796, 139.36310],
  [35.32812, 139.36620],
  [35.32828, 139.36930],
  [35.32846, 139.37240],
  [35.32864, 139.37550],
  [35.32882, 139.37860],
  [35.32902, 139.38170],
  [35.32922, 139.38480],
  [35.32942, 139.38790],
  [35.32968, 139.39110],
  [35.32992, 139.39420],
  [35.33020, 139.39730],
  [35.33048, 139.40040],
  [35.33076, 139.40320],
  [35.33105, 139.40510],
  [35.33171, 139.40625],
] as const

const routeBCoordinates: readonly Coordinate[] = [
  [35.32743, 139.34871],
  [35.32585, 139.35010],
  [35.32390, 139.35230],
  [35.32180, 139.35490],
  [35.31990, 139.35750],
  [35.31820, 139.36010],
  [35.31720, 139.36310],
  [35.31745, 139.36620],
  [35.31810, 139.36930],
  [35.31920, 139.37240],
  [35.32050, 139.37550],
  [35.32180, 139.37860],
  [35.32310, 139.38170],
  [35.32440, 139.38480],
  [35.32570, 139.38790],
  [35.32710, 139.39110],
  [35.32820, 139.39420],
  [35.32910, 139.39730],
  [35.33010, 139.40040],
  [35.33085, 139.40320],
  [35.33171, 139.40625],
] as const

export const mockRoutes: DriveRoute[] = [
  makeRoute(
    'route-a',
    'サンプルA（メインルート）',
    'サンプルA',
    '国道134号方面を通る湘南のメインルート',
    1800,
    routeACoordinates,
  ),
  makeRoute(
    'route-b',
    'サンプルB（海沿いルート）',
    'サンプルB',
    '湘南海岸を通る見晴らし重視のバイパス',
    2100,
    routeBCoordinates,
  ),
]
