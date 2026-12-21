import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Share, Text, View } from 'react-native';
import { api, uploadImage } from '../../src/api/client';
import { Glow, Crest, Medallion } from '../../src/components/heraldry';
import { area, compact, duration, km } from '../../src/format';
import { useAuth } from '../../src/state/auth';
import { colors, fonts, glow } from '../../src/theme';
import { Avatar, Button, Card, Divider, H1, Progress, Row, Screen, Stat, StatRow, T } from '../../src/ui';

interface Level { level: number; title: string; badge: string; color: string; requires: { xp: number; cells: number; distanceKm: number } }

export default function Ruler() {
  const { me, refreshMe, signOut } = useAuth();
  const [levels, setLevels] = useState<Level[]>([]);
  const [achievements, setAchievements] = useState<any[]>([]);

  useFocusEffect(useCallback(() => {
    refreshMe();
    api<Level[]>('/me/levels').then(setLevels).catch(() => {});
    api('/me/achievements').then(setAchievements).catch(() => {});
  }, [refreshMe]));

  if (!me) return null;
  const earned = achievements.filter((a) => a.earnedAt);

  const pickAvatar = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    if (r.canceled) return;
    try {
      await uploadImage('/me/avatar', r.assets[0].uri);
      await refreshMe();
    } catch (e: any) {
      Alert.alert('Portrait', e?.message ?? 'Try another image');
    }
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <Pressable onPress={() => router.push('/crest')}>
          <Crest crest={me.crest} fallbackColor={me.color} size={104} />
          <View style={{ position: 'absolute', right: -8, bottom: 6, backgroundColor: colors.text, borderRadius: 16, width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.bg }}>
            <Ionicons name="pencil" size={13} color={colors.bg} />
          </View>
        </Pressable>
        <H1 size={40} style={{ textAlign: 'center', marginTop: 8 }}>{me.empireName}</H1>
        <Row gap={8}>
          <Pressable onPress={pickAvatar}><Avatar uri={me.avatarUrl} name={me.username} size={30} /></Pressable>
          <T dim>{me.title ? `${me.title} · ` : ''}@{me.username}</T>
        </Row>
        <Text style={{ fontFamily: fonts.bodyMedium, color: colors.textDim, fontSize: 13, letterSpacing: 1.4, textTransform: 'uppercase' }}>{me.levelTitle}</Text>
        {me.region && <T mute size={12}>{me.region.district} · {me.region.state}</T>}
      </View>

      <Divider />
      <StatRow>
        <Stat label="Land" value={compact(me.stats.cellsOwned)} />
        <Stat label="Realm" value={area(me.stats.areaM2)} />
        <Stat label="Glory" value={compact(me.stats.xp)} />
      </StatRow>
      <StatRow>
        <Stat label="Marched" value={km(me.stats.totalDistanceM, 1)} />
        <Stat label="Steps" value={compact(me.stats.totalSteps)} />
        <Stat label="Afield" value={duration(me.stats.activeTimeS)} />
      </StatRow>
      <Divider />

      <Card title="Dynasty ranks">
        {levels.map((l) => {
          const reached = me.level >= l.level;
          const next = me.level + 1 === l.level;
          return (
            <Row key={l.level} gap={12} style={{ opacity: reached || next ? 1 : 0.45 }}>
              <Medallion progress={reached ? 1 : next ? me.progress?.overall ?? 0 : 0} size={40}>
                <Text style={{ fontSize: 16 }}>{l.badge}</Text>
              </Medallion>
              <View style={{ flex: 1, gap: 3 }}>
                <T bold>{l.title}</T>
                <T mute size={11}>{compact(l.requires.xp)} glory · {compact(l.requires.cells)} land · {l.requires.distanceKm} km</T>
                {next && me.progress ? <Progress value={me.progress.overall} /> : null}
              </View>
            </Row>
          );
        })}
      </Card>

      <Card title={`Honours ${earned.length}/${achievements.length}`} onPress={() => router.push('/achievements')}>
        <Row gap={10} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
          {earned.slice(0, 12).map((a) => <Text key={a.key} style={{ fontSize: 28 }}>{a.badge}</Text>)}
          {earned.length === 0 && <T mute>March to earn your first honour.</T>}
        </Row>
      </Card>

      <Button title="Edit crest and name" onPress={() => router.push('/crest')} />
      <Button title="Share my empire" icon="share-outline" variant="outline" onPress={() => Share.share({
        message: `I rule ${me.stats.cellsOwned} territories (${area(me.stats.areaM2)}) as ${me.levelTitle} of ${me.empireName} on Empire Walk. March out and claim your land!`,
      })} />
      <Button title="Treasury" icon="wallet-outline" variant="outline" onPress={() => router.push('/treasury')} />
      <Button title="Settings and privacy" icon="settings-outline" variant="outline" onPress={() => router.push('/settings')} />
      <Button title="Sign out" variant="ghost" color={colors.crimson} onPress={signOut} />
    </Screen>
  );
}
