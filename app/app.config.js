// Static settings live in app.json. This adds what depends on the build: the dev client is left out of release builds.
const hardening = require('./plugins/with-release-hardening')

module.exports = ({ config }) => {
  const release = process.env.EXIT_RELEASE === '1'
  const plugins = (config.plugins || [])
    .filter((p) => !(release && (Array.isArray(p) ? p[0] : p) === 'expo-dev-client'))
  return { ...config, plugins: [...plugins, hardening] }
}
