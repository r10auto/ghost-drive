/** ゴーストルートから外れたとみなす距離 (m) */
export const DETOUR_OFF_ROUTE_M = 100
/** 区間として扱う最小の離脱時間（秒）。GPS誤差による小刻みな離脱・合流を除外する */
export const DETOUR_MIN_OFF_SEC = 30

export interface DetourSample {
  /** 自分の経過時間（秒） */
  elapsedSec: number
  /** ゴーストルートまでの距離 (m) */
  distanceToRouteM: number
  /** 現在地対応地点のゴースト経過時間（秒） */
  ghostElapsedSec: number
}

export interface DetourState {
  status: 'on' | 'off'
  /** 最後にルート上にいたサンプル */
  lastOn: DetourSample | null
  /** 離脱した時点のサンプル（離脱直前のルート上地点） */
  depart: DetourSample | null
  /** 離脱開始の経過時間 */
  offSinceSec: number | null
}

export interface DetourResult {
  ghostId: string
  ghostName: string
  /** 自分が離脱→合流にかかった時間（秒） */
  ownSec: number
  /** ゴーストが同じ区間にかかった実績時間（秒） */
  ghostSec: number
  /** ゴーストより何秒早かったか（正=自分の方が早い） */
  diffSec: number
  /** 合流した時点の自分の経過時間（秒） */
  rejoinedAtElapsedSec: number
}

export const initialDetourState: DetourState = {
  status: 'on',
  lastOn: null,
  depart: null,
  offSinceSec: null,
}

/**
 * 離脱→合流の区間検出を1サンプル進める純粋関数。
 * - ルートから DETOUR_OFF_ROUTE_M を超えたら離脱（離脱地点は直前のルート上地点）
 * - しきい値内に戻ったら合流。離脱時間が DETOUR_MIN_OFF_SEC 未満の場合や、
 *   合流地点が離脱地点より後ろ（逆戻り）の場合は区間として扱わない
 */
export function updateDetour(
  state: DetourState,
  sample: DetourSample,
  ghost: { id: string; name: string },
): { state: DetourState; result: DetourResult | null } {
  if (state.status === 'on') {
    if (sample.distanceToRouteM <= DETOUR_OFF_ROUTE_M) {
      return { state: { ...state, lastOn: sample }, result: null }
    }
    return {
      state: {
        status: 'off',
        lastOn: state.lastOn,
        depart: state.lastOn ?? sample,
        offSinceSec: sample.elapsedSec,
      },
      result: null,
    }
  }

  // 離脱中
  if (sample.distanceToRouteM > DETOUR_OFF_ROUTE_M) {
    return { state, result: null }
  }
  const depart = state.depart
  const offDuration =
    state.offSinceSec === null ? 0 : sample.elapsedSec - state.offSinceSec
  const nextState: DetourState = {
    status: 'on',
    lastOn: sample,
    depart: null,
    offSinceSec: null,
  }
  if (!depart || offDuration < DETOUR_MIN_OFF_SEC) {
    return { state: nextState, result: null }
  }
  const ghostSec = sample.ghostElapsedSec - depart.ghostElapsedSec
  if (ghostSec <= 0) {
    // 逆戻り合流は区間として扱わない
    return { state: nextState, result: null }
  }
  const ownSec = sample.elapsedSec - depart.elapsedSec
  return {
    state: nextState,
    result: {
      ghostId: ghost.id,
      ghostName: ghost.name,
      ownSec,
      ghostSec,
      diffSec: ghostSec - ownSec,
      rejoinedAtElapsedSec: sample.elapsedSec,
    },
  }
}
