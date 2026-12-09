'use no memo'
import React from 'react'
import { FlexWidget, TextWidget } from 'react-native-android-widget'

import { deepLink, detailText, emptyText, footerText, isDrop, isEmpty, levelColor, verdictWord, type WidgetItem } from './widget-model'

export type WidgetData = { items: WidgetItem[] | null; signedIn: boolean; at: string | null }

const ROOT = { flexDirection: 'column', width: 'match_parent', height: 'match_parent', backgroundColor: '#F4F9F7', borderRadius: 24, padding: 16 } as const

/** Up to three watched tokens. Line 1: verdict dot, symbol, the verdict word. Line 2: the liquidity change. Tap a row to open it. */
export function ExitWidget({ items, signedIn, at }: WidgetData) {
  if (isEmpty(items, signedIn)) {
    return (
      <FlexWidget clickAction="OPEN_APP" style={{ ...ROOT, justifyContent: 'center', alignItems: 'center' }}>
        <TextWidget text="Exit Window" style={{ fontSize: 15, fontWeight: 'bold', color: '#0B7A5B' }} />
        <TextWidget text={emptyText()} style={{ fontSize: 16, color: '#102A22', marginTop: 6, textAlign: 'center' }} />
      </FlexWidget>
    )
  }
  const rows = items ?? []
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ ...ROOT, justifyContent: 'space-between' }}>
      <FlexWidget style={{ flexDirection: 'column', width: 'match_parent' }}>
        <TextWidget text="Exit Window" style={{ fontSize: 14, fontWeight: 'bold', color: '#0B7A5B' }} />
        {rows.map((i) => {
          const link = deepLink(i.mint)
          return (
            <FlexWidget
              key={i.mint}
              {...(link ? { clickAction: 'OPEN_URI', clickActionData: { uri: link } } : { clickAction: 'OPEN_APP' })}
              style={{ flexDirection: 'column', width: 'match_parent', paddingTop: 10 }}
            >
              <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
                <FlexWidget style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: levelColor(i.level) }} />
                <TextWidget text={i.name} style={{ fontSize: 18, fontWeight: 'bold', color: '#102A22', marginLeft: 8 }} />
                <TextWidget text={verdictWord(i.level)} style={{ fontSize: 14, fontWeight: 'bold', color: levelColor(i.level), marginLeft: 10 }} />
              </FlexWidget>
              <TextWidget text={detailText(i)} style={{ fontSize: 12, color: isDrop(i) ? '#DC2626' : '#4B5B55', marginLeft: 20 }} />
            </FlexWidget>
          )
        })}
      </FlexWidget>
      <TextWidget text={footerText(items, at)} style={{ fontSize: 11, color: '#6B7280' }} />
    </FlexWidget>
  )
}
