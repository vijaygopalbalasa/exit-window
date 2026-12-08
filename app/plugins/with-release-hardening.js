// Release hygiene for the Android build:
// - drops permissions pulled in by libraries that this app does not use (launcher badges, boot, shared storage)
// - signs the release build with our own keystore, read from environment variables (never from the repo)
const { withAndroidManifest, withAppBuildGradle } = require('expo/config-plugins')

const REMOVE = [
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.VIBRATE',
  'android.permission.READ_APP_BADGE',
  'com.sec.android.provider.badge.permission.READ',
  'com.sec.android.provider.badge.permission.WRITE',
  'com.htc.launcher.permission.READ_SETTINGS',
  'com.htc.launcher.permission.UPDATE_SHORTCUT',
  'com.sonyericsson.home.permission.BROADCAST_BADGE',
  'com.sonymobile.home.permission.PROVIDER_INSERT_BADGE',
  'com.anddoes.launcher.permission.UPDATE_COUNT',
  'com.majeur.launcher.permission.UPDATE_BADGE',
  'com.huawei.android.launcher.permission.CHANGE_BADGE',
  'com.huawei.android.launcher.permission.READ_SETTINGS',
  'com.huawei.android.launcher.permission.WRITE_SETTINGS',
  'com.oppo.launcher.permission.READ_SETTINGS',
  'com.oppo.launcher.permission.WRITE_SETTINGS',
  'me.everything.badger.permission.BADGE_COUNT_READ',
  'me.everything.badger.permission.BADGE_COUNT_WRITE',
]

module.exports = function withReleaseHardening(config) {
  config = withAndroidManifest(config, (c) => {
    const m = c.modResults.manifest
    m.$['xmlns:tools'] = 'http://schemas.android.com/tools'
    m['uses-permission'] = (m['uses-permission'] || []).filter((p) => !REMOVE.includes(p.$['android:name']))
    for (const name of REMOVE) m['uses-permission'].push({ $: { 'android:name': name, 'tools:node': 'remove' } })
    return c
  })
  config = withAppBuildGradle(config, (c) => {
    let g = c.modResults.contents
    if (!g.includes('EXIT_KEYSTORE_PATH')) {
      g = g.replace(
        'signingConfigs {',
        `signingConfigs {
        release {
            if (System.getenv("EXIT_KEYSTORE_PATH")) {
                storeFile file(System.getenv("EXIT_KEYSTORE_PATH"))
                storePassword System.getenv("EXIT_KEYSTORE_PASSWORD")
                keyAlias System.getenv("EXIT_KEY_ALIAS")
                keyPassword System.getenv("EXIT_KEY_PASSWORD")
            }
        }`,
      )
      g = g.replace(/(release \{[^}]*?)signingConfig signingConfigs\.debug/s, '$1signingConfig System.getenv("EXIT_KEYSTORE_PATH") ? signingConfigs.release : signingConfigs.debug')
    }
    c.modResults.contents = g
    return c
  })
  return config
}
