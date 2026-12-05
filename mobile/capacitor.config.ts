import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.smartwarehouse.hih2026',
  appName: '4Stack',
  webDir: 'dist',
  server: { cleartext: true },
  plugins: {
    CapacitorHttp: {
      enabled: true
    }
  }
}

export default config
