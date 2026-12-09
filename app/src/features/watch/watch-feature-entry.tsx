import Ionicons from '@expo/vector-icons/Ionicons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Pressable, Text, View } from 'react-native'

import { api, ApiError } from '@/features/api/client'
import { useSession } from '@/features/api/session'
import { TestAlertButton } from '@/features/alerts/test-alert-button'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { CoingeckoAttribution } from '@/features/ui/attribution'
import { ellipsify } from '@/features/wallet/util/ellipsify'

export function WatchFeatureEntry() {
  const router = useRouter()
  const qc = useQueryClient()
  const session = useSession()
  const watchLive = useMutation({
    mutationFn: async () => {
      // Prefer a live pool that carries the withdraw warning; fall back to the newest pool and say so.
      let f: { mint: string; name: string | null; withdraw?: boolean }
      try {
        f = await api.fresh('withdraw')
      } catch (e) {
        if (!(e instanceof ApiError) || e.code !== 'none_live') throw e
        f = await api.fresh()
      }
      await api.watch(f.mint)
      return f
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['watches'] }),
  })
  const me = useQuery({ queryKey: ['me', session?.address], queryFn: api.me, enabled: !!session, staleTime: 3_600_000 })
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
        <Text className="text-base text-neutral-600 dark:text-neutral-300">{me.data?.sgt ? 'Seeker holder: checked about every 30 seconds, up to ' + me.data.maxWatches + ' tokens.' : 'Checked about once a minute. Alerts arrive as phone notifications.'}</Text>
      </View>
      <TestAlertButton />
      <View className="gap-2">
        <Button variant="outline" isDisabled={watchLive.isPending} onPress={() => watchLive.mutate()} testID="watch-live-risky">
          {watchLive.isPending ? 'Finding one...' : 'Watch a live risky token'}
        </Button>
        {watchLive.data ? <Text className="text-sm text-green-700">{watchLive.data.withdraw ? 'Watching ' + (watchLive.data.name ?? 'a new pool') + ', a brand-new pool whose liquidity its creator can withdraw. Real alerts can land at any time.' : 'No pool with the withdraw warning is live right now, so you are watching ' + (watchLive.data.name ?? 'the newest token') + ', a brand-new pool. Real alerts can land at any time.'}</Text> : null}
        {watchLive.error ? <Text className="text-sm text-red-600">{watchLive.error instanceof ApiError ? watchLive.error.message : 'Could not start watching.'}</Text> : null}
      </View>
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
