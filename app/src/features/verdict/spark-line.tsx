import { Text, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { formatChange, seriesChange } from '@/features/verdict/format'

/** A plain price line, no axes, labelled with its own 3 hour change. Colour follows that same change. */
export function SparkLine({ points, width = 280, height = 56 }: { points: number[]; width?: number; height?: number }) {
  if (points.length < 2) return null
  const min = Math.min(...points)
  const max = Math.max(...points)
  const span = max - min || 1
  const step = width / (points.length - 1)
  const d = points.map((p, i) => (i === 0 ? 'M' : 'L') + (i * step).toFixed(1) + ' ' + (height - 4 - ((p - min) / span) * (height - 8)).toFixed(1)).join(' ')
  const change = seriesChange(points)
  const up = points[points.length - 1] >= points[0]
  const color = up ? '#16A34A' : '#DC2626'
  return (
    <View className="gap-1">
      <Svg width={width} height={height} accessibilityLabel="Price over the last three hours">
        <Path d={d} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      </Svg>
      <Text className="text-xs text-neutral-500 dark:text-neutral-400">
        Last 3 h{change !== null ? ': ' : ''}
        {change !== null ? <Text style={{ color }}>{formatChange(change)}</Text> : null}
      </Text>
    </View>
  )
}
