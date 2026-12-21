import * as Location from 'expo-location';
import React, { useState } from 'react';
import { Alert, Switch, View } from 'react-native';
import { api } from '../src/api/client';
import { useAuth } from '../src/state/auth';
import { ThemePref, useTheme } from '../src/state/theme';
import { colors } from '../src/theme';
import { Button, Card, H2, Input, Pill, Row, Screen, T } from '../src/ui';

function Toggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <View style={{ flex: 1, paddingRight: 12 }}><T bold>{label}</T><T dim size={12}>{hint}</T></View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.text, false: colors.hairline }} thumbColor={colors.bg} {...({ activeThumbColor: colors.bg } as any)} />
    </Row>
  );
}

export default function Settings() {
  const { me, refreshMe, signOut } = useAuth();
  const { pref, setPref } = useTheme();
  const [empireName, setEmpireName] = useState(me?.empireName ?? '');
  const [bio, setBio] = useState(me?.bio ?? '');
  const [weight, setWeight] = useState(String(me?.weightKg ?? 70));
  const [complaint, setComplaint] = useState('');
  if (!me) return null;

  const patch = async (body: object) => {
    try {
      await api('/me', { method: 'PATCH', body });
      await refreshMe();
    } catch (e: any) {
      Alert.alert('Settings', e?.message ?? 'Could not save');
    }
  };

  return (
    <Screen>
      <Card title="Appearance">
        <T dim size={13}>Light: black on white. Dark: white on black.</T>
        <Row gap={8}>
          {([['system', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']] as [ThemePref, string][]).map(([k, label]) => (
            <Pill key={k} label={label} active={pref === k} onPress={() => setPref(k)} />
          ))}
        </Row>
      </Card>

      <Card>
        <H2>Profile</H2>
        <Input label="Empire name" value={empireName} onChangeText={setEmpireName} maxLength={40} />
        <Input label="Bio" value={bio} onChangeText={setBio} maxLength={160} multiline />
        <Input label="Weight (kg) — for calorie estimates" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" />
        <Button title="Save profile" onPress={() => patch({ empireName, bio, weightKg: Number(weight) || 70 })} />
      </Card>

      <Card>
        <H2>Privacy</H2>
        <Toggle label="Public profile" hint="Others can view your profile and empire" value={me.privacy.profilePublic} onChange={(v) => patch({ privacy: { profilePublic: v } })} />
        <Toggle label="Appear in Nearby" hint="Show up for players in your ~4 km area (never your exact spot)" value={me.privacy.showOnNearby} onChange={(v) => patch({ privacy: { showOnNearby: v } })} />
        <Toggle label="Share to feed" hint="Auto-post achievements and big expansions" value={me.privacy.shareActivityFeed} onChange={(v) => patch({ privacy: { shareActivityFeed: v } })} />
      </Card>

      <Card>
        <H2>Home privacy zone</H2>
        <T dim size={13}>
          Nothing within this radius of your home is ever claimed or shown as yours, so your route can't reveal where you live.
          {me.hasHome ? ' A home zone is set.' : ' No home zone set yet.'}
        </T>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {[0, 200, 400, 800].map((r) => (
            <Pill key={r} label={r ? `${r} m` : 'Off'} active={me.privacy.homePrivacyRadiusM === r} onPress={() => patch({ privacy: { homePrivacyRadiusM: r } })} />
          ))}
        </Row>
        <Button title={me.hasHome ? 'Move home zone here' : 'Set home zone here'} variant="outline" onPress={async () => {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
          await patch({ home: { lat: pos.coords.latitude, lng: pos.coords.longitude }, ...(me.privacy.homePrivacyRadiusM ? {} : { privacy: { homePrivacyRadiusM: 400 } }) });
          Alert.alert('Home zone saved', 'Your home location is stored privately and never shown to anyone.');
        }} />
        {me.hasHome && <Button title="Remove home zone" variant="ghost" color={colors.textDim} onPress={() => patch({ home: null })} />}
      </Card>

      <Card>
        <H2>Safety</H2>
        <T dim size={13}>Only walk on public streets, parks and paths. Never enter private property or restricted areas to claim territory. Stay aware of traffic.</T>
        <Input placeholder="Describe a problem or complaint" value={complaint} onChangeText={setComplaint} multiline maxLength={2000} />
        <Button title="Send to support" variant="outline" color={colors.gold} disabled={!complaint.trim()} onPress={async () => {
          await api('/reports', { body: { kind: 'complaint', reason: 'other', details: complaint } });
          setComplaint('');
          Alert.alert('Thanks', 'Our team will get back to you.');
        }} />
      </Card>

      <Button title="Delete my account" variant="ghost" color={colors.danger} onPress={() =>
        Alert.alert('Delete account?', 'This permanently deletes your profile, activity history and GPS data. Your territory is released.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: async () => {
            try { await api('/me', { method: 'DELETE' }); await signOut(); } catch (e: any) { Alert.alert('Delete account', e?.message); }
          } },
        ])} />
    </Screen>
  );
}
