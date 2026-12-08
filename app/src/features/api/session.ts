import { useStore } from '@nanostores/react'
import { atom } from 'nanostores'
import { createMMKV } from 'react-native-mmkv'

const storage = createMMKV({ id: 'exit-window-session' })
const KEY = 'session'

export type StoredSession = { address: string; session: string }

function read(): StoredSession | null {
  const raw = storage.getString(KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as StoredSession
  } catch {
    return null
  }
}

const $session = atom<StoredSession | null>(read())

export const loadSession = () => $session.get()

export function saveSession(s: StoredSession) {
  storage.set(KEY, JSON.stringify(s))
  $session.set(s)
}

export function clearSession() {
  storage.remove(KEY)
  $session.set(null)
}

export const useSession = () => useStore($session)
