export interface TrackPoint {
  lat: number
  lng: number
  elapsedSeconds: number
}

export interface DriveRoute {
  id: 'route-a' | 'route-b'
  name: string
  shortName: string
  description: string
  durationSeconds: number
  points: TrackPoint[]
}

export interface DriveSession {
  currentRouteId: DriveRoute['id']
  ghostRouteId: DriveRoute['id']
  elapsedSeconds: number
  speed: 1 | 5 | 10 | 20
  isPlaying: boolean
}
