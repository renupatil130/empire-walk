import { Platform } from 'react-native';
import { AdEventType, RewardedAd, RewardedAdEventType, TestIds } from 'react-native-google-mobile-ads';
import { api } from './api/client';

/**
 * Rewarded ads for Bronze coins. The reward is granted by our server only after Google's
 * server-side verification callback, so the app never credits itself. The ad unit must have SSV
 * enabled with the callback URL https://<api>/ads/admob/ssv.
 */
const UNIT = Platform.select({
  ios: process.env.EXPO_PUBLIC_ADMOB_REWARDED_IOS,
  android: process.env.EXPO_PUBLIC_ADMOB_REWARDED_ANDROID,
}) ?? TestIds.REWARDED;

export async function watchAdForBronze(userId: string): Promise<{ amount: number; credited: boolean }> {
  const { nonce } = await api<{ nonce: string; amount: number }>('/ads/bronze/start', { body: {} });
  const ad = RewardedAd.createForAdRequest(UNIT, {
    serverSideVerificationOptions: { userId, customData: nonce },
  });
  await new Promise<void>((resolve, reject) => {
    let earned = false;
    const offs = [
      ad.addAdEventListener(RewardedAdEventType.LOADED, () => ad.show().catch(reject)),
      ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => { earned = true; }),
      ad.addAdEventListener(AdEventType.CLOSED, () => {
        offs.forEach((o) => o());
        earned ? resolve() : reject(new Error('Watch the whole ad to earn bronze'));
      }),
      ad.addAdEventListener(AdEventType.ERROR, (e) => { offs.forEach((o) => o()); reject(new Error(e?.message ?? 'No ad available right now')); }),
    ];
    ad.load();
  });
  // Google's callback usually lands within a few seconds.
  for (let i = 0; i < 10; i++) {
    const s = await api<{ status: string; amount: number }>(`/ads/bronze/${nonce}`);
    if (s.status === 'rewarded') return { amount: s.amount, credited: s.amount > 0 };
    await new Promise((r) => setTimeout(r, 1500));
  }
  return { amount: 0, credited: false };
}
