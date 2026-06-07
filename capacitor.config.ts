import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.lumen.link',
  appName: 'Lumen Link',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;
