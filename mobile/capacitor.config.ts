import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.smartwarehouse.hih2026',
  appName: 'Smart Warehouse',
  webDir: 'dist',
  // Local demonstration only; use HTTPS for deployments.
  server: { cleartext: true }
}

export default config
