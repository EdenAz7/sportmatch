import type { CapacitorConfig } from '@capacitor/cli'

// TODO: pick the final bundle id with Eden before the first store upload – it can't be changed later.
const config: CapacitorConfig = {
  appId: 'il.sportmatch.app',
  appName: 'SportMatch',
  webDir: 'dist',
  android: { allowMixedContent: false },
  plugins: {
    FirebaseMessaging: { presentationOptions: ['badge', 'sound', 'alert'] },
  },
}

export default config
