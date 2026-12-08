import { useMutation } from '@tanstack/react-query'
import { Button } from 'heroui-native/button'
import { Text, View } from 'react-native'

import { api, ApiError } from '@/features/api/client'

/** Sends a real push through the server and Firebase, so a judge sees an alert inside their own session. */
export function TestAlertButton() {
  const m = useMutation({ mutationFn: () => api.testAlert() })
  return (
    <View className="gap-2">
      <Button variant="outline" isDisabled={m.isPending} onPress={() => m.mutate()} testID="test-alert-button">
        {m.isPending ? 'Sending...' : 'Send test alert'}
      </Button>
      {m.isSuccess ? <Text className="text-sm text-green-700">Sent. It should arrive in a few seconds.</Text> : null}
      {m.error ? <Text className="text-sm text-red-600">{m.error instanceof ApiError ? m.error.message : 'Could not send the test alert.'}</Text> : null}
    </View>
  )
}
