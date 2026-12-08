import { getBase64Decoder } from '@solana/kit'
import type { Account, SignInOutput, SignInPayload, SolanaClusterId } from '@wallet-ui/react-native-kit'
import * as Linking from 'expo-linking'
import { useMutation } from '@tanstack/react-query'

import { SIWS_DOMAIN } from '@/config'
import { api } from '@/features/api/client'
import { saveSession } from '@/features/api/session'
import { getFcmToken } from '@/features/alerts/notifications'

const STATEMENT = 'Sign in to Exit Window so it can send you alerts about tokens you watch.'

function requestId() {
  const b = new Uint8Array(12)
  crypto.getRandomValues(b)
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

/** Permission -> push token -> server nonce -> wallet Sign-In With Solana -> register this phone. */
export function useEnableAlerts({
  account,
  cluster,
  signIn,
}: {
  account: Account
  cluster: SolanaClusterId
  signIn: (payload: SignInPayload) => Promise<SignInOutput>
}) {
  return useMutation({
    mutationFn: async () => {
      // No Google push service on this device (some emulators): still sign in, alerts then show on this phone only
      // while the app is running. A denied notification permission is a real stop and is shown as such.
      let fcmToken: string
      try {
        fcmToken = await getFcmToken()
      } catch (e) {
        if (e instanceof Error && e.message.includes('turned off')) throw e
        fcmToken = 'local:' + requestId()
      }
      const { nonce } = await api.nonce()
      const issuedAt = new Date()
      const uri = Linking.createURL('/')
      const payload: SignInPayload = {
        address: account.address.toString(),
        chainId: cluster,
        domain: SIWS_DOMAIN,
        expirationTime: new Date(issuedAt.getTime() + 60_000).toISOString(),
        issuedAt: issuedAt.toISOString(),
        nonce,
        notBefore: issuedAt.toISOString(),
        requestId: requestId(),
        statement: STATEMENT,
        uri,
        version: '1',
      }
      const out = await signIn(payload)
      if (out.account.address.toString() !== payload.address) throw new Error('The wallet signed in with a different account.')
      const dec = getBase64Decoder()
      const res = await api.register({
        address: payload.address,
        signedMessage: dec.decode(out.signedMessage),
        signature: dec.decode(out.signature),
        fcmToken,
      })
      saveSession({ address: res.address, session: res.session })
      return res.address
    },
  })
}
