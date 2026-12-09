import { Linking, Pressable, Text } from 'react-native'

import { COINGECKO_URL } from '@/config'

/** Shown on every screen that displays CoinGecko data. */
export function CoingeckoAttribution() {
  return (
    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(COINGECKO_URL)} className="items-center py-3">
      <Text className="text-xs text-neutral-500 dark:text-neutral-400">Powered by CoinGecko API</Text>
    </Pressable>
  )
}
