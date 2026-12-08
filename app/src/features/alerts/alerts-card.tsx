import type { Account, useMobileWallet } from '@wallet-ui/react-native-kit'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { useSession } from '@/features/api/session'
import { TestAlertButton } from '@/features/alerts/test-alert-button'
import { useEnableAlerts } from '@/features/alerts/use-enable-alerts'
import { formatError } from '@/features/wallet/util/format-error'

export function AlertsCard({ account, wallet }: { account: Account; wallet: ReturnType<typeof useMobileWallet> }) {
  const { cluster } = useAppCluster()
  const session = useSession()
  const enable = useEnableAlerts({ account, cluster: cluster.id, signIn: wallet.signIn })
  const on = !!session && session.address === account.address.toString()

  return (
    <Card className="gap-3 p-5">
      <Card.Title className="text-xl font-bold">Alerts</Card.Title>
      <Card.Description className="leading-relaxed">
        {on
          ? 'This phone is registered. Watched tokens will ping you here.'
          : 'Sign in with your wallet to register this phone. It signs a message only, no funds move, and an empty wallet works.'}
      </Card.Description>
      {on ? (
        <TestAlertButton />
      ) : (
        <View className="gap-2">
          <Button isDisabled={enable.isPending} onPress={() => enable.mutate()} testID="enable-alerts-button">
            {enable.isPending ? 'Waiting for wallet...' : 'Turn on alerts'}
          </Button>
          {enable.error ? <Text className="text-sm text-red-600">{formatError(enable.error)}</Text> : null}
        </View>
      )}
    </Card>
  )
}
