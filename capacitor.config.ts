import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.courtedge.tablet',
  appName: 'CourtEdge',
  webDir: 'dist-web',
  backgroundColor: '#F4EFE1',
  android: {
    path: 'android',
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
      style: 'LIGHT',
    },
  },
};

export default config;
