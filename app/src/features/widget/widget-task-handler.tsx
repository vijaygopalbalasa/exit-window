'use no memo'
import React from 'react'
import type { WidgetTaskHandlerProps } from 'react-native-android-widget'

import { ExitWidget } from './exit-widget'
import { loadWidgetData } from './refresh'

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(<ExitWidget {...await loadWidgetData()} />)
      break
    default:
      break
  }
}
