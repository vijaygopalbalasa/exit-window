import Ionicons from '@expo/vector-icons/Ionicons'
import { address, getBase58Decoder, getBase64Encoder, getTransactionDecoder } from '@solana/kit'
import { useMutation, useQuery } from '@tanstack/react-query'
import type { Account, useMobileWallet } from '@wallet-ui/react-native-kit'
import { Button } from 'heroui-native/button'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { waitForConfirmation } from '@/features/sell/confirm'
import { fetchQuote, fetchSwapTx, type ParsedQuote } from '@/features/sell/jupiter'
import { mainnetRpc } from '@/features/wallet/data-access/mainnet-rpc'

type Held = { raw: bigint; decimals: number }

async function heldAmount(owner: string, mint: string): Promise<Held> {
  const res = await mainnetRpc.getTokenAccountsByOwner(address(owner), { mint: address(mint) }, { encoding: 'jsonParsed' }).send()
  let raw = 0n
  let decimals = 0
  for (const a of res.value) {
    const t = (a.account.data as { parsed?: { info?: { tokenAmount?: { amount?: string; decimals?: number } } } }).parsed?.info?.tokenAmount
    if (t?.amount) raw += BigInt(t.amount)
    if (typeof t?.decimals === 'number') decimals = t.decimals
  }
  return { raw, decimals }
}

const fmt = (raw: bigint, decimals: number) => {
  const n = Number(raw) / 10 ** decimals
  return n >= 1000 ? Math.round(n).toLocaleString('en-US') : String(Math.round(n * 1e4) / 1e4)
}

/**
 * Shown on a token you hold when a wallet is connected. Quotes a sale of your whole balance for SOL through Jupiter,
 * shows the result, and only after you confirm hands the transaction to your wallet to approve. Mainnet.
 */
export function SellCard({ account, wallet, mint }: { account: Account; wallet: ReturnType<typeof useMobileWallet>; mint: string }) {
  const owner = account.address.toString()
  const held = useQuery({ queryKey: ['held', owner, mint], queryFn: () => heldAmount(owner, mint), staleTime: 15_000, retry: 1 })
  const [quote, setQuote] = useState<ParsedQuote | null>(null)

  const getQuote = useMutation({
    mutationFn: async () => {
      if (!held.data || held.data.raw <= 0n) throw new Error('You do not hold this token.')
      return fetchQuote(mint, held.data.raw)
    },
    onSuccess: setQuote,
  })

  const sell = useMutation({
    mutationFn: async () => {
      if (!quote) throw new Error('Get a quote first.')
      const b64 = await fetchSwapTx(quote.raw, owner)
      const tx = getTransactionDecoder().decode(getBase64Encoder().encode(b64))
      // The wallet signs and sends in one step (Mobile Wallet Adapter), then we wait for the network to confirm it.
      const { context } = await mainnetRpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
      const sigs = await wallet.signAndSendTransactions(tx, context.slot)
      const first = (sigs as unknown as Uint8Array[])[0]
      if (!first) throw new Error('The wallet did not return a signature.')
      const signature = getBase58Decoder().decode(first)
      const state = await waitForConfirmation({
        getStatus: async () => {
          const res = await mainnetRpc.getSignatureStatuses([signature as never], { searchTransactionHistory: false }).send()
          return res.value[0] as never
        },
      })
      return { signature, state }
    },
  })

  if (held.isLoading || !held.data || held.data.raw <= 0n) return null
  const { raw, decimals } = held.data

  return (
    <View className="gap-3 rounded-3xl border border-neutral-200 p-5 dark:border-neutral-800" testID="sell-card">
      <View className="flex-row items-center gap-2">
        <Ionicons name="exit-outline" size={22} color="#DC2626" />
        <Text className="text-lg font-bold text-neutral-900 dark:text-white">You hold {fmt(raw, decimals)}</Text>
      </View>
      {!quote ? (
        <Button variant="outline" isDisabled={getQuote.isPending} onPress={() => getQuote.mutate()} testID="sell-quote">
          {getQuote.isPending ? 'Getting a quote...' : 'Sell all on Jupiter'}
        </Button>
      ) : sell.isSuccess ? (
        <Text className={sell.data.state === 'confirmed' ? 'text-base text-green-700' : 'text-base text-amber-700'}>
          {sell.data.state === 'confirmed' ? 'Sold. Confirmed on Solana.' : 'Sent, but not confirmed yet. Check your wallet before trying again.'} Signature {sell.data.signature.slice(0, 8)}...{sell.data.signature.slice(-8)}
        </Text>
      ) : (
        <>
          <Text className="text-base text-neutral-800 dark:text-neutral-200">
            Selling all of it gets about {quote.outSol.toFixed(quote.outSol < 1 ? 4 : 2)} SOL. Price impact {quote.priceImpactPct}%, slippage up to 1%.
          </Text>
          <Button isDisabled={sell.isPending} onPress={() => sell.mutate()} testID="sell-confirm">
            {sell.isPending ? 'Waiting for your wallet...' : 'Confirm in my wallet'}
          </Button>
          <Button variant="outline" isDisabled={sell.isPending} onPress={() => { setQuote(null); sell.reset() }}>
            Cancel
          </Button>
          <Text className="text-xs text-neutral-500 dark:text-neutral-400">Your wallet shows the swap and asks you to approve. Exit Window never moves funds on its own.</Text>
        </>
      )}
      {getQuote.error ? <Text className="text-sm text-red-600">{getQuote.error instanceof Error ? getQuote.error.message : 'Could not get a quote.'}</Text> : null}
      {sell.error ? <Text className="text-sm text-red-600">{sell.error instanceof Error ? sell.error.message : 'The sale did not go through.'}</Text> : null}
    </View>
  )
}
