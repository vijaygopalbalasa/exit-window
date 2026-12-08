# Exit Window app

The Android app (Expo / React Native, native). See the [repository README](../README.md) for what it does and how it uses CoinGecko and Solana Mobile.

```bash
npm ci
npx tsc --noEmit
node --test src/features/sell/jupiter.test.ts src/features/verdict/parse-token.test.ts
EXPO_PUBLIC_API_BASE=https://<your-host> ../scripts/build-apk.sh   # release APK for arm64 and x86_64
```

Scaffolded from the official `solana-mobile` Expo template (`expo-kit-wallet`), Apache-2.0 (see LICENSE). Wallet connect and sign-in use `@wallet-ui/react-native-kit`.
