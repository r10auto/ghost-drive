import { useEffect, useMemo, useState } from 'react'
import { mockRoutes } from '../data/mockRoutes'
import {
  deleteRecordedSession,
  importSessionJson,
  listRecordedSessions,
  renameRecordedSession,
  saveRecordedSession,
} from '../services/driveStorage'
import { importGpxFile } from '../services/gpxImport'
import type { DriveSession } from '../types/drive'

/** セッション一覧と再生ルート／ゴーストの選択、CRUDを管理する */
export function useSessions(setMessage: (message: string) => void) {
  const [recordedSessions, setRecordedSessions] = useState<DriveSession[]>([])
  const [sessionsLoaded, setSessionsLoaded] = useState(false)
  const [currentRouteId, setCurrentRouteId] = useState(mockRoutes[0].id)
  const [ghostRouteId, setGhostRouteId] = useState(mockRoutes[1].id)

  useEffect(() => {
    void listRecordedSessions().then((loaded) => {
      setRecordedSessions(loaded)
      setSessionsLoaded(true)
    })
  }, [])

  const sessions = useMemo(
    () => [...recordedSessions, ...mockRoutes],
    [recordedSessions],
  )
  const currentRoute =
    sessions.find((session) => session.id === currentRouteId) ?? mockRoutes[0]
  const ghostRoute =
    sessions.find((session) => session.id === ghostRouteId) ?? mockRoutes[1]

  const refresh = async () => setRecordedSessions(await listRecordedSessions())

  const saveSession = async (session: DriveSession) => {
    await saveRecordedSession(session)
    await refresh()
  }

  const handleDelete = async (session: DriveSession) => {
    await deleteRecordedSession(session.id)
    await refresh()
    if (currentRouteId === session.id) setCurrentRouteId(mockRoutes[0].id)
    if (ghostRouteId === session.id) setGhostRouteId(mockRoutes[1].id)
    setMessage(`削除しました: ${session.name}`)
  }

  const handleRename = async (session: DriveSession) => {
    const name = window.prompt('新しい名前', session.name)
    if (!name) return
    await renameRecordedSession(session.id, name)
    await refresh()
  }

  const handleImport = async (file: File) => {
    try {
      const session = await importSessionJson(file)
      await refresh()
      setMessage(`インポートしました: ${session.name}`)
    } catch {
      setMessage('JSONのインポートに失敗しました')
    }
  }

  const handleImportGpx = async (file: File) => {
    try {
      const session = await importGpxFile(
        file,
        sessions.map((item) => item.name),
      )
      await refresh()
      setMessage(`GPXをインポートしました: ${session.name}`)
    } catch (error) {
      const reason = error instanceof Error ? error.message : '不明なエラー'
      setMessage(`GPXのインポートに失敗しました（${reason}）`)
    }
  }

  return {
    sessions,
    sessionsLoaded,
    currentRoute,
    ghostRoute,
    currentRouteId,
    ghostRouteId,
    setCurrentRouteId,
    setGhostRouteId,
    saveSession,
    refreshSessions: refresh,
    handleDelete,
    handleRename,
    handleImport,
    handleImportGpx,
  }
}
