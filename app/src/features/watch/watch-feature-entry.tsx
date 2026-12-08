import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Pressable, Text, View } from 'react-native'

import { api } from '@/features/api/client'
import { useSession } from '@/features/api/session'
import { TestAlertButton } from '@/features/alerts/test-alert-button'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { CoingeckoAttribution } from '@/features/ui/attribution'
import { ellipsify } from '@/features/wallet/util/ellipsify'

export function WatchFeatureEntry() {
  const router = useRouter()
  const qc = useQueryClient()
  const session = useSession()
  const list = useQuery({ queryKey: ['watches', session?.address], queryFn: api.watches, enabled: !!session })

  if (!session) {
    return (
      <ShellUiPage>
        <View className="gap-3 pt-2">
          <Text className="text-2xl font-bold text-neutral-900 dark:text-white">Watching</Text>
          <Text className="text-base text-neutral-600 dark:text-neutral-300">
            Connect a wallet and turn on alerts. A watched token pings your phone when its liquidity leaves, holders sell, or selling spikes. A wallet with no funds works.
          </Text>
          <Button onPress={() => router.navigate('/wallet')}>Go to Wallet</Button>
        </View>
        <CoingeckoAttribution />
      </ShellUiPage>
    )
  }

  const watches = list.data?.watches ?? []
  return (
    <ShellUiPage>
      <View className="gap-1 pt-2">
        <Text className="text-2xl font-bold text-neutral-900 dark:text-white">Watching</Text>
        <Text className="text-base text-neutral-600 dark:text-neutral-300">Checked about once a minute. Alerts arrive as phone notifications.</Text>
      </View>
      <TestAlertButton />
      {watches.length === 0 && !list.isLoading ? (
        <Text className="text-base text-neutral-500">Nothing watched yet. Check a token and tap Watch.</Text>
      ) : null}
      <View className="gap-3">
        {watches.map((w) => (
          <View key={w.mint} className="flex-row items-center gap-3 rounded-2xl border border-neutral-200 p-4 dark:border-neutral-800">
            <Pressable className="flex-1" onPress={() => router.navigate({ pathname: '/', params: { mint: w.mint } })}>
              <Text className="text-base font-semibold text-neutral-900 dark:text-white">{w.label ?? 'Token'}</Text>
              <Text className="text-sm text-neutral-500">{ellipsify(w.mint)}</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Stop watching"
              onPress={async () => {
                await api.unwatch(w.mint)
                await qc.invalidateQueries({ queryKey: ['watches'] })
              }}
            >
              <Ionicons name="trash-outline" size={20} color="#6B7280" />
            </Pressable>
          </View>
        ))}
      </View>
      <CoingeckoAttribution />
    </ShellUiPage>
  )
}
