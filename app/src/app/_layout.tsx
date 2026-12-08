import '../global.css'

import Ionicons from '@expo/vector-icons/Ionicons'
import * as Notifications from 'expo-notifications'
import { useRouter } from 'expo-router'
import { Tabs } from 'expo-router/js-tabs'
import { ShareIntentProvider } from 'expo-share-intent'
import { useEffect } from 'react'

import { configureNotifications, ensureChannel } from '@/features/alerts/notifications'
import { useTokenRefresh } from '@/features/alerts/use-token-refresh'
import { AppProviders } from '@/features/core/data-access/app-providers'
import { useTheme } from '@/features/shell/data-access/use-theme'

configureNotifications()

export default function Layout() {
  return (
    <ShareIntentProvider>
      <AppProviders>
        <AppTabs />
      </AppProviders>
    </ShareIntentProvider>
  )
}

function useAlertTaps() {
  const router = useRouter()
  useEffect(() => {
    void ensureChannel()
    const open = (data: Record<string, unknown> | undefined) => {
      const mint = data && typeof data.mint === 'string' ? data.mint : null
      if (mint) router.navigate({ pathname: '/', params: { mint } })
    }
    const last = Notifications.getLastNotificationResponse()
    if (last) open(last.notification.request.content.data)
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data))
    return () => sub.remove()
  }, [router])
}

function AppTabs() {
  const { backgroundColor, isDark, mutedColor, tintColor } = useTheme()
  useAlertTaps()
  useTokenRefresh()

  const icon = (on: keyof typeof Ionicons.glyphMap, off: keyof typeof Ionicons.glyphMap) =>
    function TabIcon({ color, focused, size }: { color: unknown; focused: boolean; size: number }) {
      return <Ionicons color={color as string} name={focused ? on : off} size={size} />
    }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor },
        tabBarActiveTintColor: tintColor,
        tabBarHideOnKeyboard: true,
        tabBarInactiveTintColor: mutedColor,
        tabBarStyle: { backgroundColor, borderTopColor: isDark ? '#1F2937' : '#E5E7EB' },
      }}
    >
      <Tabs.Screen name="(check)" options={{ tabBarIcon: icon('shield-checkmark', 'shield-checkmark-outline'), title: 'Check' }} />
      <Tabs.Screen name="(watch)" options={{ tabBarIcon: icon('notifications', 'notifications-outline'), title: 'Watching' }} />
      <Tabs.Screen name="(wallet)" options={{ tabBarIcon: icon('wallet', 'wallet-outline'), title: 'Wallet' }} />
    </Tabs>
  )
}
