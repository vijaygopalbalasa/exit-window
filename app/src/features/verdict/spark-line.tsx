import Svg, { Path } from 'react-native-svg'

/** A plain price line, no axes. Green if the last point is at or above the first, red if below. */
export function SparkLine({ points, width = 280, height = 56 }: { points: number[]; width?: number; height?: number }) {
  if (points.length < 2) return null
  const min = Math.min(...points)
  const max = Math.max(...points)
  const span = max - min || 1
  const step = width / (points.length - 1)
  const d = points.map((p, i) => (i === 0 ? 'M' : 'L') + (i * step).toFixed(1) + ' ' + (height - 4 - ((p - min) / span) * (height - 8)).toFixed(1)).join(' ')
  const up = points[points.length - 1] >= points[0]
  return (
    <Svg width={width} height={height} accessibilityLabel="Price over the last three hours">
      <Path d={d} stroke={up ? '#16A34A' : '#DC2626'} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  )
}
