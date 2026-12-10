import '../global.css'
import { clearAlertBanner, setAlertBanner } from '@/features/alerts/banner-store'
import { bannerForNotification, routeForNotification } from '@/features/alerts/route'

import Ionicons from '@expo/vector-icons/Ionicons'
import * as Notifications from 'expo-notifications'
import { useRouter } from 'expo-router'
import { Tabs } from 'expo-router/js-tabs'
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { configureNotifications, ensureChannel } from '@/features/alerts/notifications'
import { useTokenRefresh } from '@/features/alerts/use-token-refresh'
import { AppProviders } from '@/features/core/data-access/app-providers'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { refreshWidget } from '@/features/widget/refresh'
import { requestCheckTop } from '@/features/verdict/nav'
import { watchKey } from '@/features/widget/widget-model'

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
    const open = (r: Notifications.NotificationResponse) => {
      const c = r.notification.request.content
      const banner = bannerForNotification(c.data, { title: c.title, body: c.body })
      if (banner) setAlertBanner(banner)
      else clearAlertBanner()
      router.navigate(routeForNotification(c.data) as never)
    }
    const last = Notifications.getLastNotificationResponse()
    if (last) open(last)
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      open(r)
      void refreshWidget(true)
    })
    // An alert that arrives while the app is open redraws the home-screen widget too.
    const got = Notifications.addNotificationReceivedListener(() => void refreshWidget(true))
    return () => {
      sub.remove()
      got.remove()
    }
  }, [router])
}

// Redraw the widget when the app opens and whenever the watch list changes. No timer: no extra polling.
function useWidgetRefresh() {
  const qc = useQueryClient()
  useEffect(() => {
    void refreshWidget(true)
    let key: string | null = null
    return qc.getQueryCache().subscribe((e) => {
      if (e.type === 'updated' && e.query.queryKey[0] === 'watches' && e.action.type === 'success') {
        // A token added or removed redraws at once; a refetch of the same list stays throttled.
        const next = watchKey(e.query.state.data as { watches?: { mint: string }[] } | undefined)
        const changed = key !== null && next !== key
        key = next
        void refreshWidget(changed)
      }
    })
  }, [qc])
}

// A token shared into the app while another tab is showing opens on the Check tab, where it is read.
function useShareToCheck() {
  const router = useRouter()
  const { hasShareIntent } = useShareIntentContext()
  useEffect(() => {
    if (hasShareIntent) router.navigate('/' as never)
  }, [hasShareIntent, router])
}

function AppTabs() {
  const { backgroundColor, isDark, mutedColor, tintColor } = useTheme()
  useAlertTaps()
  useShareToCheck()
  useTokenRefresh()
  useWidgetRefresh()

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
      <Tabs.Screen
        name="(check)"
        listeners={({ navigation }) => ({ tabPress: () => { if (navigation.isFocused()) requestCheckTop() } })}
        options={{ tabBarIcon: icon('shield-checkmark', 'shield-checkmark-outline'), title: 'Check' }}
      />
      <Tabs.Screen name="(watch)" options={{ tabBarIcon: icon('notifications', 'notifications-outline'), title: 'Watching' }} />
      <Tabs.Screen name="(wallet)" options={{ tabBarIcon: icon('wallet', 'wallet-outline'), title: 'Wallet' }} />
    </Tabs>
  )
}
