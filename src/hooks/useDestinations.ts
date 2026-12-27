import { useEffect, useState } from 'react'
import {
  deleteDestination,
  listDestinations,
  loadSelectedDestinationId,
  saveDestination,
  saveSelectedDestinationId,
} from '../services/destinationStorage'
import type { Destination, LatLng } from '../types/drive'

/** 保存済み目的地の一覧と選択中目的地を管理する */
export function useDestinations() {
  const [destinations, setDestinations] = useState<Destination[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    loadSelectedDestinationId(),
  )

  useEffect(() => {
    void listDestinations().then(setDestinations)
  }, [])

  const destination = destinations.find((item) => item.id === selectedId) ?? null

  const select = (id: string | null) => {
    setSelectedId(id)
    saveSelectedDestinationId(id)
  }

  const addDestination = async (name: string, point: LatLng) => {
    const created: Destination = {
      id: crypto.randomUUID(),
      name,
      lat: point.lat,
      lng: point.lng,
      createdAt: new Date().toISOString(),
    }
    await saveDestination(created)
    setDestinations(await listDestinations())
    select(created.id)
    return created
  }

  /** ストレージから再読込する（バックアップ復元後など） */
  const reloadDestinations = async () => {
    setDestinations(await listDestinations())
    setSelectedId(loadSelectedDestinationId())
  }

  const removeDestination = async (target: Destination) => {
    await deleteDestination(target.id)
    setDestinations(await listDestinations())
    if (selectedId === target.id) select(null)
  }

  return { destinations, destination, selectedId, select, addDestination, removeDestination, reloadDestinations }
}
