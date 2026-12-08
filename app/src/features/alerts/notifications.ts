import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'

export const ALERT_CHANNEL = 'alerts'

/** Show alerts even while the app is open, so "Send test alert" is visible in a judge's session. */
export function configureNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  })
}

export async function ensureChannel() {
  if (Platform.OS !== 'android') return
  await Notifications.setNotificationChannelAsync(ALERT_CHANNEL, {
    name: 'Token alerts',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
  })
}

export async function getFcmToken(): Promise<string> {
  await ensureChannel()
  let perm = await Notifications.getPermissionsAsync()
  if (!perm.granted) perm = await Notifications.requestPermissionsAsync()
  if (!perm.granted) throw new Error('Notifications are turned off. Allow them for Exit Window in Android settings, then try again.')
  const token = await Notifications.getDevicePushTokenAsync()
  if (typeof token.data !== 'string' || !token.data) throw new Error('Could not get a push token from this device.')
  return token.data
}
