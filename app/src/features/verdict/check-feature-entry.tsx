import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useShareIntentContext } from 'expo-share-intent'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Button } from 'heroui-native/button'
import { Input } from 'heroui-native/input'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BackHandler, Pressable, Text, View } from 'react-native'

import { useAlertBanner } from '@/features/alerts/banner-store'
import { api, ApiError } from '@/features/api/client'
import { SellCard } from '@/features/sell/sell-card'
import { useSession } from '@/features/api/session'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { CoingeckoAttribution } from '@/features/ui/attribution'
import { onCheckTop } from '@/features/verdict/nav'
import { extractMint } from '@/features/verdict/parse-token'
import { VerdictCard } from '@/features/verdict/verdict-card'

// Examples for a first run. Jupiter's token is established; the second is a thin, ten-day-old pool; the third is a live new pool that carries the "can withdraw the liquidity" warning, found by the server.
const EXAMPLE_SAFE = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const EXAMPLE_RISKY = 'DtWUpaL3p6C8xX8e14C8fKa55WsFvT9mtrYhCapdsZ8b'

export function CheckFeatureEntry() {
  const params = useLocalSearchParams<{ mint?: string }>()
  const router = useRouter()
  const qc = useQueryClient()
  const session = useSession()
  const wallet = useMobileWallet()
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext()
  const [input, setInput] = useState('')
  const [mint, setMint] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const scrollRef = useRef<{ scrollTo: (o: { y: number; animated: boolean }) => void }>(null)
  const resultY = useRef(0)
  const wantScroll = useRef(false)
  const scrollY = useRef(0)

  const toTop = useCallback(() => scrollRef.current?.scrollTo({ y: 0, animated: true }), [])
  /** Back to the input and examples: forget the result and scroll up. */
  const showInput = useCallback(() => {
    setMint(null)
    setNote(null)
    toTop()
  }, [toTop])

  // The Check tab pressed while on Check brings the input and examples back into view.
  useEffect(() => onCheckTop(toTop), [toTop])
  // Android Back on a verdict returns to the input first (scroll up, then clear the result), and only exits from the bare screen.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (scrollY.current > 40) {
          toTop()
          return true
        }
        if (mint) {
          showInput()
          return true
        }
        return false
      })
      return () => sub.remove()
    }, [mint, showInput, toTop]),
  )

  function submit(text: string) {
    const m = extractMint(text)
    if (!m) {
      setMint(null)
      setNote('No Solana token address found in that text.')
      return
    }
    setNote(null)
    wantScroll.current = true
    setInput(m)
    // Pressing Check again after an error must try again, not show the old error.
    if (qc.getQueryState(['verdict', m])?.status === 'error') void qc.resetQueries({ queryKey: ['verdict', m] })
    setMint(m)
  }

  useEffect(() => {
    if (hasShareIntent) {
      submit(shareIntent.text ?? shareIntent.webUrl ?? '')
      resetShareIntent()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasShareIntent])

  useEffect(() => {
    if (params.mint) submit(String(params.mint))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.mint])

  // The reason shown above the card comes from the push that opened it, never from a link.
  const alertText = useAlertBanner(mint)

  const verdict = useQuery({
    queryKey: ['verdict', mint],
    queryFn: () => api.verdict(mint as string),
    enabled: !!mint,
    retry: 1,
  })

  // When a verdict arrives, bring it to the top of the screen so it is the first thing seen, not the input form.
  useEffect(() => {
    if (verdict.data && !verdict.isFetching && wantScroll.current) {
      wantScroll.current = false
      const id = setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, resultY.current), animated: true }), 60)
      return () => clearTimeout(id)
    }
  }, [verdict.data, verdict.isFetching])

  const [freshBusy, setFreshBusy] = useState(false)
  async function tryFresh() {
    setFreshBusy(true)
    try {
      const f = await api.fresh('withdraw')
      submit(f.mint)
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : 'Could not find a pool right now.')
    } finally {
      setFreshBusy(false)
    }
  }

  const watch = useQuery({ queryKey: ['watches', session?.address], queryFn: api.watches, enabled: !!session })
  const watching = !!watch.data?.watches.some((w) => w.mint === mint)

  async function toggleWatch() {
    if (!mint) return
    try {
      if (watching) await api.unwatch(mint)
      else await api.watch(mint)
      await qc.invalidateQueries({ queryKey: ['watches'] })
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : 'Could not update the watchlist.')
    }
  }

  return (
    <ShellUiPage scrollRef={scrollRef} onScrollY={(y) => { scrollY.current = y }}>
      <View className="gap-1 pt-2">
        <Text className="text-2xl font-bold text-neutral-900 dark:text-white">Check a token</Text>
        <Text className="text-base text-neutral-600 dark:text-neutral-300">Share any Solana token to Exit Window, or paste its address.</Text>
      </View>
      <View className="gap-3">
        <Input autoCapitalize="none" autoCorrect={false} onChangeText={setInput} placeholder="Token address or link" value={input} testID="token-input" />
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button
              variant="outline"
              onPress={async () => {
                const t = await Clipboard.getStringAsync()
                setInput(t)
                submit(t)
              }}
            >
              Paste
            </Button>
          </View>
          <View className="flex-1">
            <Button onPress={() => submit(input)} testID="check-button">
              Check
            </Button>
          </View>
        </View>
      </View>
      <View className="gap-2">
        <Text className="text-sm font-medium text-neutral-500 dark:text-neutral-400">Or try an example</Text>
        <View className="flex-row gap-2">
          <View className="flex-1">
            <Button size="sm" variant="outline" onPress={() => submit(EXAMPLE_SAFE)} testID="example-safe">
              Established
            </Button>
          </View>
          <View className="flex-1">
            <Button size="sm" variant="outline" onPress={() => submit(EXAMPLE_RISKY)} testID="example-risky">
              Thin and risky
            </Button>
          </View>
          <View className="flex-1">
            <Button size="sm" variant="outline" isDisabled={freshBusy} onPress={() => void tryFresh()} testID="example-fresh">
              Withdrawable pool
            </Button>
          </View>
        </View>
      </View>
      {note ? <Text className="text-base text-red-600">{note}</Text> : null}
      {verdict.isFetching ? <Text className="text-base text-neutral-500">Reading the chain data...</Text> : null}
      {verdict.error && !verdict.isFetching ? <Text className="text-base text-red-600">{verdict.error instanceof ApiError ? verdict.error.message : 'Could not load this token.'}</Text> : null}
      {verdict.data && !verdict.isFetching ? (
        <View className="gap-6" onLayout={(e) => { resultY.current = e.nativeEvent.layout.y }} testID="result">
          {alertText ? (
            <View className="rounded-2xl bg-amber-100 px-4 py-3" testID="alert-banner">
              <Text className="text-base font-semibold text-amber-900">{alertText}</Text>
            </View>
          ) : null}
          <VerdictCard verdict={verdict.data} />
          <CoingeckoAttribution />
          <Pressable accessibilityRole="button" onPress={showInput} testID="check-another">
            <Text className="text-center text-base font-medium text-emerald-700 dark:text-emerald-400">Check another token</Text>
          </Pressable>
          {wallet.account && mint ? <SellCard account={wallet.account} mint={mint} wallet={wallet} /> : null}
          {session ? (
            <Button variant={watching ? 'outline' : 'primary'} onPress={() => void toggleWatch()} testID="watch-button">
              <View className="flex-row items-center gap-2">
                <Ionicons name={watching ? 'notifications-off-outline' : 'notifications-outline'} size={18} color={watching ? '#6B7280' : '#FFFFFF'} />
                <Button.Label>{watching ? 'Stop watching' : 'Watch this token'}</Button.Label>
              </View>
            </Button>
          ) : (
            <Button variant="outline" onPress={() => router.navigate('/wallet')}>
              Turn on alerts in the Wallet tab to watch this token
            </Button>
          )}
        </View>
      ) : null}
      {verdict.data ? null : <CoingeckoAttribution />}
    </ShellUiPage>
  )
}
