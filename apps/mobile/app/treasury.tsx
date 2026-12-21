import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Location from 'expo-location';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { watchAdForBronze } from '../src/ads';
import { api } from '../src/api/client';
import type { Offer, Wallet } from '../src/api/types';
import { Glow, Coin } from '../src/components/heraldry';
import { compact } from '../src/format';
import { useAuth } from '../src/state/auth';
import { colors, fonts, glow } from '../src/theme';
import { Button, Card, Empty, Input, Loading, Row, Screen, Section, T, Tabs } from '../src/ui';

type Tab = 'vault' | 'cash' | 'offers' | 'history';
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const REASONS: Record<string, string> = {
  coin_spot: 'Treasure collected', ad_reward: 'Ad watched', walk: 'March reward', challenge: 'Decree fulfilled', territory_upkeep: 'Land upkeep',
  redemption: 'Redeemed', refund: 'Refund', shop: 'Bazaar purchase',
};
function until(iso: string) {
  const s = Math.max(0, (new Date(iso).getTime() - Date.now()) / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

export default function Treasury() {
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const { me, refreshMe } = useAuth();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'vault');
  const [w, setW] = useState<Wallet | null>(null);
  const [kyc, setKyc] = useState<any>(undefined);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [gold, setGold] = useState('');
  const [silver, setSilver] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    api<Wallet>('/me/wallet').then(setW).catch(() => {});
    api('/me/kyc').then(setKyc).catch(() => setKyc(null));
    api('/redemptions?limit=30').then(setHistory).catch(() => {});
    const pos = await Location.getLastKnownPositionAsync().catch(() => null);
    api<Offer[]>(pos ? `/offers?lat=${pos.coords.latitude}&lng=${pos.coords.longitude}` : '/offers').then(setOffers).catch(() => {});
    refreshMe();
  }, [refreshMe]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!w || !me) return <Screen><Loading /></Screen>;
  const adsLeft = w.ads.maxPerDay - w.ads.watchedToday;
  const g = Math.max(0, Math.floor(Number(gold) || 0));
  const s = Math.max(0, Math.floor(Number(silver) || 0));
  const cashValue = g * w.rates.goldValuePaise + s * w.rates.silverValuePaise;

  const watchAd = () => {
    Alert.alert('Earn bronze', `Watch a short video ad to receive ${w.ads.perAd} bronze coins. Bronze can be spent in the Bazaar on items and small partner discounts.`, [
      { text: 'No thanks', style: 'cancel' },
      {
        text: 'Watch ad', onPress: async () => {
          setBusy(true);
          try {
            const r = await watchAdForBronze(me.id);
            Alert.alert(r.credited ? `+${r.amount} bronze` : 'Reward pending', r.credited ? 'Added to your treasury.' : 'It will appear shortly once verified.');
            load();
          } catch (e: any) {
            Alert.alert('No reward', e?.message ?? 'Try again later');
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const cashOut = async () => {
    setBusy(true);
    try {
      const r = await api<any>('/redemptions/cash', { body: { gold: g, silver: s } });
      Alert.alert('Request sent', `${rupees(r.value_paise - r.withheld_paise)} to ${r.upi} once approved (usually within 2 working days).`);
      setGold(''); setSilver('');
      load();
    } catch (e: any) {
      Alert.alert('Cash-out', e?.message ?? 'Could not request cash-out');
    } finally {
      setBusy(false);
    }
  };

  const redeem = (o: Offer) => {
    Alert.alert(o.title, `Spend ${o.coin_cost} ${o.coin_kind} coins?${o.partner ? `\nRedeem at ${o.partner}.` : ''}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Redeem', onPress: async () => {
          try {
            const r = await api<any>(`/offers/${o.id}/redeem`, { body: {} });
            Alert.alert('Your code', r.coupon_code, [{ text: 'Copy', onPress: () => Clipboard.setStringAsync(r.coupon_code) }, { text: 'Done' }]);
            load();
          } catch (e: any) { Alert.alert('Bazaar', e?.message); }
        },
      },
    ]);
  };

  return (
    <Screen>
      {/* Vault header — always visible */}
      <Card accent={colors.gold} padding={14}>
        <Row style={{ justifyContent: 'space-around' }}>
          {(['gold', 'silver', 'bronze'] as const).map((k) => (
            <View key={k} style={{ alignItems: 'center', gap: 4 }}>
              <Glow size={52} color={k === 'gold' ? colors.gold : k === 'silver' ? colors.silver : colors.bronze}><Coin kind={k} size={52} /></Glow>
              <Text style={{ fontFamily: fonts.number, fontSize: 24, color: k === 'gold' ? colors.goldLight : k === 'silver' ? colors.silver : colors.bronze }}>{compact(w[k])}</Text>
              {k !== 'bronze' && w.pending[k] ? <T mute size={11}>+{w.pending[k]} pending</T> : <T mute size={11}>{k === 'bronze' ? 'in-app only' : ' '}</T>}
            </View>
          ))}
        </Row>
        <T dim size={13} style={{ textAlign: 'center' }}>Gold & silver worth {rupees(w.cashValuePaise)} · 1 gold = {rupees(w.rates.goldValuePaise)}, 1 silver = {rupees(w.rates.silverValuePaise)}</T>
      </Card>

      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { key: 'vault', label: 'Vault' }, { key: 'cash', label: 'Cash out' }, { key: 'offers', label: 'Bazaar' }, { key: 'history', label: 'Ledger' },
      ]} />

      {tab === 'vault' && (
        <>
          <Card title="How treasure is won">
            <Row gap={12}><Coin kind="gold" size={30} /><View style={{ flex: 1 }}><T bold>Gold · every Sunday</T>
              <T dim size={13}>{w.schedule.goldLive ? `Live now! Vanishes in ${until(w.schedule.goldEndsAt!)}.` : `Next gold rush in ${until(w.schedule.nextGoldAt)}.`} March to marked monuments, parks and squares.</T></View></Row>
            <Row gap={12}><Coin kind="silver" size={30} /><View style={{ flex: 1 }}><T bold>Silver · every two days</T>
              <T dim size={13}>Current silver refreshes in {until(w.schedule.silverEndsAt)}. Each spot can be collected once per cycle.</T></View></Row>
            <Row gap={12}><Coin kind="bronze" size={30} /><View style={{ flex: 1 }}><T bold>Bronze · daily, from ads</T>
              <T dim size={13}>{adsLeft > 0 ? `${adsLeft} of ${w.ads.maxPerDay} left today.` : 'All collected today — back tomorrow.'} Spend it in the Bazaar.</T></View></Row>
            <Button title={adsLeft > 0 ? `Watch ad · +${w.ads.perAd} bronze` : 'Come back tomorrow'} icon="play-circle" color={colors.bronze}
              disabled={adsLeft <= 0} loading={busy} onPress={watchAd} />
            <Button title="Find treasure on the War Map" icon="map" variant="outline" onPress={() => router.push('/(tabs)/map')} />
          </Card>
        </>
      )}

      {tab === 'cash' && (
        <>
          {kyc === undefined ? <Loading /> : !kyc || kyc.status !== 'verified' ? (
            <Card accent={colors.crimson} title="Verify your identity">
              <T dim size={13}>
                {kyc?.status === 'pending' ? 'Your details are being reviewed. This usually takes a day.' :
                  kyc?.status === 'rejected' ? `Verification was declined: ${kyc.note ?? 'please check your details'}.` :
                    'To send real money we need your name, PAN and UPI ID. This keeps the treasury fair and is required for payouts.'}
              </T>
              {kyc?.status !== 'pending' && <Button title={kyc ? 'Update details' : 'Verify now'} icon="shield-checkmark" onPress={() => router.push('/kyc')} />}
            </Card>
          ) : (
            <Card title="Send to UPI">
              <T dim size={13}>Paying to {kyc.upi} ({kyc.fullName}). Minimum {rupees(w.rates.minCashoutPaise)}, up to {rupees(w.rates.maxCashoutPerMonthPaise)} a month.</T>
              <Row gap={10}>
                <View style={{ flex: 1 }}><Input label={`Gold (have ${w.gold})`} keyboardType="number-pad" value={gold} onChangeText={setGold} placeholder="0" /></View>
                <View style={{ flex: 1 }}><Input label={`Silver (have ${w.silver})`} keyboardType="number-pad" value={silver} onChangeText={setSilver} placeholder="0" /></View>
              </Row>
              <Row style={{ justifyContent: 'space-between' }}>
                <T dim>You receive</T>
                <Text style={{ fontFamily: fonts.number, fontSize: 24, color: colors.goldLight }}>
                  {rupees(cashValue - Math.round(cashValue * w.rates.withholdingPercent / 100))}
                </Text>
              </Row>
              {w.rates.withholdingPercent > 0 && <T mute size={12}>{w.rates.withholdingPercent}% is withheld as required by law.</T>}
              <Button title="Request cash-out" icon="cash" loading={busy} disabled={cashValue < w.rates.minCashoutPaise || g > w.gold || s > w.silver} onPress={cashOut} />
              <T mute size={11}>Coins are held while your request is reviewed and returned if it is declined.</T>
            </Card>
          )}
        </>
      )}

      {tab === 'offers' && (
        <>
          {offers.length === 0 && <Empty icon="storefront-outline" text="No offers in your area yet. Local partners are joining soon." />}
          {(['shop_offer', 'gift_coupon'] as const).map((kind) => {
            const list = offers.filter((o) => o.kind === kind);
            if (!list.length) return null;
            return (
              <View key={kind} style={{ gap: 10 }}>
                <Section title={kind === 'shop_offer' ? 'Nearby merchants' : 'Gift coupons'} />
                {list.map((o) => {
                  const soldOut = o.available != null && o.available <= 0;
                  const used = o.redeemed_by_me >= o.per_user_limit;
                  return (
                    <Card key={o.id} padding={12}>
                      <Row gap={12}>
                        <View style={{ width: 46, height: 46, borderRadius: 3, borderWidth: 1, borderColor: colors.goldDark, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0B0910' }}>
                          <Ionicons name={kind === 'gift_coupon' ? 'gift' : 'pricetag'} size={22} color={colors.goldLight} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <T bold>{o.title}</T>
                          <T dim size={12}>{o.partner ? `${o.partner}${o.distance_m != null ? ` · ${o.distance_m < 1000 ? `${Math.round(o.distance_m)} m` : `${(o.distance_m / 1000).toFixed(1)} km`}` : ''}` : o.description ?? ''}</T>
                        </View>
                        <Pressable disabled={soldOut || used} onPress={() => redeem(o)} style={{ alignItems: 'center', opacity: soldOut || used ? 0.4 : 1 }}>
                          <Row gap={4}><Coin kind={o.coin_kind} size={18} /><Text style={{ fontFamily: fonts.number, fontSize: 17, color: colors.text }}>{o.coin_cost}</Text></Row>
                          <T size={11} color={colors.gold}>{used ? 'Redeemed' : soldOut ? 'Sold out' : 'Redeem'}</T>
                        </Pressable>
                      </Row>
                    </Card>
                  );
                })}
              </View>
            );
          })}
          <Button title="Royal shop (map themes & frames)" icon="color-palette" variant="outline" onPress={() => router.push('/shop')} />
        </>
      )}

      {tab === 'history' && (
        <>
          <Section title="Redemptions" />
          {history.length === 0 && <T mute>Nothing redeemed yet.</T>}
          {history.map((r) => (
            <Card key={r.id} padding={12} onPress={r.coupon_code ? () => { Clipboard.setStringAsync(r.coupon_code); Alert.alert('Copied', r.coupon_code); } : undefined}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <T bold>{r.type === 'cash' ? `Cash-out ${rupees(r.value_paise - r.withheld_paise)}` : r.title}</T>
                  <T dim size={12}>{new Date(r.created_at).toLocaleDateString()}{r.coupon_code ? ` · ${r.coupon_code}` : ''}{r.payout_ref ? ` · ref ${r.payout_ref}` : ''}</T>
                </View>
                <T size={12} color={['paid', 'issued'].includes(r.status) ? colors.jade : ['rejected', 'failed'].includes(r.status) ? colors.danger : colors.gold}>{r.status.toUpperCase()}</T>
              </Row>
            </Card>
          ))}
          <Section title="Coin ledger" />
          {w.ledger.map((l, i) => (
            <Row key={i} gap={10} style={{ paddingVertical: 4, borderBottomWidth: 1, borderColor: colors.border }}>
              <Coin kind={l.kind} size={18} />
              <T style={{ flex: 1 }} size={14}>{REASONS[l.reason] ?? l.reason}</T>
              <Text style={{ fontFamily: fonts.number, fontSize: 15, color: l.amount > 0 ? colors.jade : colors.crimson }}>{l.amount > 0 ? '+' : ''}{l.amount}</Text>
              <T mute size={11} style={{ width: 70, textAlign: 'right' }}>{new Date(l.created_at).toLocaleDateString()}</T>
            </Row>
          ))}
        </>
      )}
    </Screen>
  );
}
