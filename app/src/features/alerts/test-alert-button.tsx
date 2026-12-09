import { useMutation } from '@tanstack/react-query'
import * as Notifications from 'expo-notifications'
import { Button } from 'heroui-native/button'
import { Text, View } from 'react-native'

import { api, ApiError } from '@/features/api/client'

const TITLE = 'Test alert'
const BODY = 'This is what a real alert looks like. Your phone is set up.'

/**
 * Sends a real push through the server and Firebase, so a judge sees an alert inside their own session.
 * If the push cannot be delivered (no Google push service on this device), the same alert is shown locally.
 */
export function TestAlertButton() {
  const m = useMutation({
    mutationFn: async (): Promise<'push' | 'local'> => {
      try {
        await api.testAlert()
        return 'push'
      } catch (e) {
        if (e instanceof ApiError && e.status === 502) {
          await Notifications.scheduleNotificationAsync({ content: { title: TITLE, body: BODY }, trigger: { channelId: 'alerts', seconds: 1 } as Notifications.NotificationTriggerInput })
          return 'local'
        }
        throw e
      }
    },
  })
  return (
    <View className="gap-2">
      <Button variant="outline" isDisabled={m.isPending} onPress={() => m.mutate()} testID="test-alert-button">
        {m.isPending ? 'Sending...' : 'Send test alert'}
      </Button>
      {m.data === 'push' ? <Text className="text-sm text-green-700">Sent. It usually arrives within a minute.</Text> : null}
      {m.data === 'local' ? <Text className="text-sm text-green-700">Shown on this phone. Push delivery is not available on this device.</Text> : null}
      {m.error ? <Text className="text-sm text-red-600">{m.error instanceof ApiError ? m.error.message : 'Could not send the test alert.'}</Text> : null}
    </View>
  )
}
