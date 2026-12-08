import * as Notifications from 'expo-notifications'
import { useEffect } from 'react'

import { api } from '@/features/api/client'
import { useSession } from '@/features/api/session'

/** FCM tokens rotate. While signed in, keep the server's copy current so alerts keep arriving. */
export function useTokenRefresh() {
  const session = useSession()
  useEffect(() => {
    if (!session) return
    let cancelled = false
    void (async () => {
      try {
        const perm = await Notifications.getPermissionsAsync()
        if (!perm.granted) return
        const t = await Notifications.getDevicePushTokenAsync()
        if (!cancelled && typeof t.data === 'string') await api.deviceToken(t.data)
      } catch {
        // offline or not yet registered: the next launch tries again
      }
    })()
    const sub = Notifications.addPushTokenListener((t) => {
      if (typeof t.data === 'string') void api.deviceToken(t.data).catch(() => undefined)
    })
    return () => {
      cancelled = true
      sub.remove()
    }
  }, [session])
}
