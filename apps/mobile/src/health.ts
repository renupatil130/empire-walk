import { Platform } from 'react-native';
import { Pedometer } from 'expo-sensors';

/**
 * Step counts for a session window. Order of preference:
 *  iOS:     Apple Health (HealthKit) → CoreMotion pedometer
 *  Android: Health Connect → live step-counter subscription during the session
 * Health platform modules need a development build (they are not in Expo Go); every call
 * here fails soft so the app still works without them.
 */

let androidLiveSteps = 0;
let androidSub: { remove: () => void } | null = null;

export async function stepSensorAvailable() {
  try {
    return await Pedometer.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function requestMotionPermission() {
  try {
    const r = await Pedometer.requestPermissionsAsync();
    return r.granted;
  } catch {
    return false;
  }
}

export function startLiveSteps(onSteps?: (n: number) => void) {
  androidLiveSteps = 0;
  androidSub?.remove();
  androidSub = Pedometer.watchStepCount((r) => {
    androidLiveSteps = r.steps;
    onSteps?.(r.steps);
  });
}

export function stopLiveSteps() {
  androidSub?.remove();
  androidSub = null;
}

async function healthKitSteps(start: Date, end: Date): Promise<number | null> {
  try {
    const HK = require('react-native-health').default;
    const perms = { permissions: { read: [HK.Constants.Permissions.StepCount], write: [] } };
    await new Promise<void>((res, rej) => HK.initHealthKit(perms, (e: unknown) => (e ? rej(e) : res())));
    return await new Promise<number>((res, rej) =>
      HK.getStepCount({ startDate: start.toISOString(), endDate: end.toISOString(), includeManuallyAdded: false },
        (e: unknown, r: { value: number }) => (e ? rej(e) : res(Math.round(r.value)))));
  } catch {
    return null;
  }
}

async function healthConnectSteps(start: Date, end: Date): Promise<number | null> {
  try {
    const HC = require('react-native-health-connect');
    if (!(await HC.initialize())) return null;
    await HC.requestPermission([{ accessType: 'read', recordType: 'Steps' }]);
    const r = await HC.aggregateRecord({
      recordType: 'Steps',
      timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end.toISOString() },
    });
    return typeof r?.COUNT_TOTAL === 'number' ? r.COUNT_TOTAL : null;
  } catch {
    return null;
  }
}

/** Best available step count for [start, end]. Returns null when no source is available. */
export async function stepsBetween(start: Date, end: Date): Promise<number | null> {
  if (Platform.OS === 'ios') {
    const hk = await healthKitSteps(start, end);
    if (hk != null && hk > 0) return hk;
    try {
      return (await Pedometer.getStepCountAsync(start, end)).steps;
    } catch {
      return null;
    }
  }
  const hc = await healthConnectSteps(start, end);
  if (hc != null && hc > 0) return Math.max(hc, androidLiveSteps);
  return androidLiveSteps > 0 ? androidLiveSteps : (await stepSensorAvailable()) ? 0 : null;
}
