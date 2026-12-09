import Ionicons from '@expo/vector-icons/Ionicons'
import * as Clipboard from 'expo-clipboard'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import type { Verdict, VerdictLevel } from '@/features/api/client'
import { changeText, changeTone, formatPrice } from '@/features/verdict/format'
import { displayName, shortMint } from '@/features/verdict/token-name'
import { SparkLine } from '@/features/verdict/spark-line'

const COLOR: Record<VerdictLevel, string> = { ok: '#16A34A', note: '#2563EB', warn: '#D97706', bad: '#DC2626', unknown: '#6B7280' }
const ICON: Record<VerdictLevel, keyof typeof Ionicons.glyphMap> = {
  ok: 'checkmark-circle',
  note: 'information-circle',
  warn: 'alert-circle',
  bad: 'close-circle',
  unknown: 'help-circle',
}

export function VerdictCard({ verdict }: { verdict: Verdict }) {
  const name = displayName(verdict.token)
  const [copied, setCopied] = useState(false)
  const tone = changeTone(verdict.market?.change1h)
  const toneColor = tone === 'up' ? '#16A34A' : tone === 'down' ? '#DC2626' : '#6B7280'
  return (
    <View className="gap-4 rounded-3xl border border-neutral-200 p-5 dark:border-neutral-800" testID="verdict-card">
      <View className="gap-1">
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="text-sm font-medium text-neutral-500 dark:text-neutral-400">{name}</Text>
          {verdict.token.mint ? (
            <Pressable
              accessibilityLabel="Copy token address"
              onPress={async () => {
                await Clipboard.setStringAsync(verdict.token.mint as string)
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }}
              testID="mint-copy"
            >
              <Text className="text-sm text-neutral-400 dark:text-neutral-500">{copied ? 'Copied' : shortMint(verdict.token.mint)}</Text>
            </Pressable>
          ) : null}
        </View>
        <View className="flex-row items-center gap-2">
          <Ionicons color={COLOR[verdict.level]} name={ICON[verdict.level]} size={30} />
          <Text className="text-3xl font-bold" style={{ color: COLOR[verdict.level] }} testID="verdict-headline">
            {verdict.headline}
          </Text>
        </View>
      </View>
      {verdict.market && verdict.market.priceUsd !== null ? (
        <View className="gap-2" testID="market">
          <View className="flex-row items-baseline gap-3">
            <Text className="text-xl font-semibold text-neutral-900 dark:text-white">{formatPrice(verdict.market.priceUsd)}</Text>
            {changeText(verdict.market.change1h) ? (
              <Text className="text-base font-medium" style={{ color: toneColor }}>
                {changeText(verdict.market.change1h)} in 1h
              </Text>
            ) : null}
          </View>
          {verdict.market.spark ? <SparkLine points={verdict.market.spark} /> : null}
        </View>
      ) : null}
      <View className="gap-3">
        {verdict.lines.map((l) => (
          <View key={l.id} className="flex-row items-start gap-3">
            <Ionicons color={COLOR[l.level]} name={ICON[l.level]} size={20} style={{ marginTop: 1 }} />
            <Text className="flex-1 text-base leading-snug text-neutral-900 dark:text-neutral-100">{l.text}</Text>
          </View>
        ))}
      </View>
      <Text className="text-xs text-neutral-500 dark:text-neutral-400">Not financial advice. Read from public onchain data, up to a minute old.</Text>
    </View>
  )
}
