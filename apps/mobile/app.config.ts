import type { ExpoConfig } from 'expo/config';

/**
 * Environment (put in apps/mobile/.env or your EAS secrets):
 *  EXPO_PUBLIC_API_URL            e.g. https://api.empirewalk.app   (dev: http://<your-LAN-IP>:4000)
 *  EXPO_PUBLIC_GOOGLE_WEB_ID / _IOS_ID / _ANDROID_ID   OAuth client IDs for Google sign-in
 *  EXPO_PUBLIC_MAPBOX_TOKEN       Mapbox public access token (pk.…) for the satellite map
 *  RNMAPBOX_MAPS_DOWNLOAD_TOKEN   Mapbox secret token with DOWNLOADS:READ (build time only, never shipped)
 *  ADMOB_ANDROID_APP_ID / ADMOB_IOS_APP_ID           AdMob app IDs (defaults are Google's test IDs)
 *  EXPO_PUBLIC_ADMOB_REWARDED_ANDROID / _IOS          Rewarded ad unit IDs (defaults are test units)
 *  EXPO_PUBLIC_PHONE_LOGIN=true   Show phone (SMS) sign-in; only when the API has SMS_PROVIDER=twilio
 *  APP_VERSION / APP_BUILD_NUMBER Set by CI (version name and Android versionCode)
 */
const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';
const googleIds = !!(process.env.EXPO_PUBLIC_GOOGLE_WEB_ID && process.env.EXPO_PUBLIC_GOOGLE_ANDROID_ID);
const buildNumber = Number(process.env.APP_BUILD_NUMBER ?? 1);

const config: ExpoConfig = {
  name: 'Empire Walk',
  slug: 'empire-walk',
  scheme: 'empirewalk',
  version: process.env.APP_VERSION ?? '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  backgroundColor: '#000000',
  ios: {
    bundleIdentifier: 'app.empirewalk',
    buildNumber: String(buildNumber),
    supportsTablet: false,
    infoPlist: {
      NSLocationWhenInUseUsageDescription:
        'Empire Walk uses your location during walks and runs to map your route and grow your territory.',
      NSLocationAlwaysAndWhenInUseUsageDescription:
        'Allow background location so your walk keeps counting while your phone is in your pocket.',
      NSMotionUsageDescription: 'Step counts help verify that your activity is real walking or running.',
      NSHealthShareUsageDescription: 'Read steps, distance and workouts from Apple Health to credit your fitness stats.',
      NSHealthUpdateUsageDescription: 'Save your Empire Walk sessions as workouts in Apple Health.',
      UIBackgroundModes: ['location', 'fetch', 'remote-notification'],
    },
    entitlements: { 'com.apple.developer.healthkit': true },
  },
  android: {
    package: 'app.empirewalk',
    versionCode: buildNumber,
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#000000', monochromeImage: './assets/adaptive-icon.png' },
    // Not used by the app; some come in through libraries or the development template.
    blockedPermissions: [
      'android.permission.RECORD_AUDIO', 'android.permission.READ_MEDIA_AUDIO', 'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
    permissions: [
      'ACCESS_FINE_LOCATION',
      'ACCESS_COARSE_LOCATION',
      'ACCESS_BACKGROUND_LOCATION',
      'FOREGROUND_SERVICE',
      'FOREGROUND_SERVICE_LOCATION',
      'ACTIVITY_RECOGNITION',
      'POST_NOTIFICATIONS',
      'android.permission.health.READ_STEPS',
      'android.permission.health.READ_DISTANCE',
      'android.permission.health.READ_EXERCISE',
    ],
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-font',
    [
      'expo-location',
      {
        isAndroidBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true,
      },
    ],
    ['expo-notifications', { color: '#000000', icon: './assets/notification-icon.png' }],
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 180, resizeMode: 'contain', backgroundColor: '#000000',
      dark: { image: './assets/splash-icon.png', backgroundColor: '#000000' } }],
    ['expo-image-picker', { photosPermission: 'Choose a profile picture or group logo.' }],
    ['expo-build-properties', {
      android: {
        minSdkVersion: 26,
        // Phones only need ARM builds; skipping x86 halves build time and APK size.
        buildArchs: ['arm64-v8a', 'armeabi-v7a'],
        // Only allow plain http to a local dev server; production talks to the API over https.
        usesCleartextTraffic: apiUrl.startsWith('http://'),
      },
    }],
    'react-native-health-connect', // ships its own Expo module + config plugin
    ['react-native-health', { isClinicalDataEnabled: false }],
    // The secret download token is read from RNMAPBOX_MAPS_DOWNLOAD_TOKEN at build time and never shipped in the app.
    '@rnmapbox/maps',
    './plugins/withReleaseSigning',
    [
      'react-native-google-mobile-ads',
      {
        androidAppId: process.env.ADMOB_ANDROID_APP_ID ?? 'ca-app-pub-3940256099942544~3347511713',
        iosAppId: process.env.ADMOB_IOS_APP_ID ?? 'ca-app-pub-3940256099942544~1458002511',
        userTrackingUsageDescription: 'Lets us show you more relevant ads when you choose to watch one for Bronze coins.',
      },
    ],
  ],
  experiments: { typedRoutes: true },
  extra: {
    apiUrl,
    phoneLogin: process.env.EXPO_PUBLIC_PHONE_LOGIN === 'true',
    googleLogin: googleIds,
    mapboxToken: process.env.EXPO_PUBLIC_MAPBOX_TOKEN ?? '',
  },
};

export default config;
