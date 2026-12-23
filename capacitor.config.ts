import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.courtedge.tablet',
  appName: 'CourtEdge',
  webDir: 'dist-web',
  backgroundColor: '#0B0F17',
  android: {
    path: 'android',
  },
};

export default config;
