'use no memo'
import React from 'react'
import { FlexWidget, TextWidget } from 'react-native-android-widget'

import { deepLink, detailText, footerText, isDrop, levelColor, type WidgetItem } from './widget-model'

export type WidgetData = { items: WidgetItem[] | null; signedIn: boolean; at: string | null }

/** Up to three watched tokens: a colour dot for the verdict, the name, the liquidity change. Tapping a row opens that token. */
export function ExitWidget({ items, signedIn, at }: WidgetData) {
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{ flexDirection: 'column', width: 'match_parent', height: 'match_parent', backgroundColor: '#F4F9F7', borderRadius: 24, padding: 14 }}
    >
      <TextWidget text="Exit Window" style={{ fontSize: 14, fontWeight: 'bold', color: '#0B7A5B' }} />
      {(items ?? []).map((i) => {
        const link = deepLink(i.mint)
        return (
          <FlexWidget
            key={i.mint}
            {...(link ? { clickAction: 'OPEN_URI', clickActionData: { uri: link } } : { clickAction: 'OPEN_APP' })}
            style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent', paddingTop: 6 }}
          >
            <FlexWidget style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: levelColor(i.level) }} />
            <TextWidget text={i.name} style={{ fontSize: 15, fontWeight: 'bold', color: '#102A22', marginLeft: 8 }} />
            <TextWidget text={detailText(i)} style={{ fontSize: 13, color: isDrop(i) ? '#DC2626' : '#4B5B55', marginLeft: 8 }} />
          </FlexWidget>
        )
      })}
      <TextWidget text={footerText(items, signedIn, at)} style={{ fontSize: 11, color: '#6B7280', marginTop: 8 }} />
    </FlexWidget>
  )
}
