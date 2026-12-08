import type { Account, useMobileWallet } from '@wallet-ui/react-native-kit'
import { View } from 'react-native'

import { AlertsCard } from '@/features/alerts/alerts-card'
import { CoingeckoAttribution } from '@/features/ui/attribution'
import { WalletFeatureAccount } from '@/features/wallet/wallet-feature-account'

export function WalletFeatureConnected({
  account,
  wallet,
}: {
  account: Account
  wallet: ReturnType<typeof useMobileWallet>
}) {
  return (
    <View className="gap-6">
      <WalletFeatureAccount account={account} disconnect={wallet.disconnect} />
      <AlertsCard account={account} wallet={wallet} />
      <CoingeckoAttribution />
    </View>
  )
}
