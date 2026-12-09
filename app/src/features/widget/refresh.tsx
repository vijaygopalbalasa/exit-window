import React from 'react'
import { requestWidgetUpdate } from 'react-native-android-widget'
import { createMMKV } from 'react-native-mmkv'

import { api } from '@/features/api/client'
import { loadSession } from '@/features/api/session'

import { ExitWidget, type WidgetData } from './exit-widget'
import { parseWidgetResponse } from './widget-model'

export const WIDGET_NAME = 'ExitWindowWatch'

const cache = createMMKV({ id: 'exit-window-widget' })
let lastRefresh = 0

/** Fetches the widget list. A failed fetch keeps the last good list, so a bad network never blanks the widget. */
export async function loadWidgetData(): Promise<WidgetData> {
  if (!loadSession()) return { items: null, signedIn: false, at: null }
  try {
    const parsed = parseWidgetResponse(await api.widget())
    if (parsed) {
      const data = { items: parsed.items, signedIn: true, at: parsed.at }
      cache.set('last', JSON.stringify(data))
      return data
    }
  } catch {
    // fall through to the cached list
  }
  try {
    const raw = cache.getString('last')
    if (raw) return JSON.parse(raw) as WidgetData
  } catch {
    // ignore a corrupt cache
  }
  return { items: null, signedIn: true, at: null }
}

/** Redraws every placed widget. Called when the app opens, when an alert arrives or is tapped, and when the watch list changes. */
export async function refreshWidget(force = false): Promise<void> {
  const now = Date.now()
  if (!force && now - lastRefresh < 45_000) return
  lastRefresh = now
  try {
    await requestWidgetUpdate({
      widgetName: WIDGET_NAME,
      renderWidget: async () => <ExitWidget {...await loadWidgetData()} />,
    })
  } catch {
    // no widget placed, or the host is not ready: nothing to do
  }
}
