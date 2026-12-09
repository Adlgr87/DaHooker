import type { CapacitorConfig } from '@capacitor/cli';

// JsxposedX Web — Capacitor native wrapper.
// The appId is a reverse-DNS identifier and cannot be changed after publishing.

const config: CapacitorConfig = {
  appId: 'com.jsxposedx.web',
  appName: 'JsxposedX Web',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#0f172a',
  },
  ios: {
    backgroundColor: '#0f172a',
    contentInset: 'never',
    scheme: 'jsxposedx',
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
    },
  },
};

export default config;
