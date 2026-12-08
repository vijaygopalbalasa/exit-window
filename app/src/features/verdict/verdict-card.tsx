import Ionicons from '@expo/vector-icons/Ionicons'
import { Text, View } from 'react-native'

import type { Verdict, VerdictLevel } from '@/features/api/client'

const COLOR: Record<VerdictLevel, string> = { ok: '#16A34A', note: '#2563EB', warn: '#D97706', bad: '#DC2626', unknown: '#6B7280' }
const ICON: Record<VerdictLevel, keyof typeof Ionicons.glyphMap> = {
  ok: 'checkmark-circle',
  note: 'information-circle',
  warn: 'alert-circle',
  bad: 'close-circle',
  unknown: 'help-circle',
}

export function VerdictCard({ verdict }: { verdict: Verdict }) {
  const name = verdict.token.symbol ?? verdict.token.name ?? 'Token'
  return (
    <View className="gap-4 rounded-3xl border border-neutral-200 p-5 dark:border-neutral-800" testID="verdict-card">
      <View className="gap-1">
        <Text className="text-sm font-medium text-neutral-500 dark:text-neutral-400">{name}</Text>
        <View className="flex-row items-center gap-2">
          <Ionicons color={COLOR[verdict.level]} name={ICON[verdict.level]} size={30} />
          <Text className="text-3xl font-bold" style={{ color: COLOR[verdict.level] }} testID="verdict-headline">
            {verdict.headline}
          </Text>
        </View>
      </View>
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
