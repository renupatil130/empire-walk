import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Share, Text, View } from 'react-native';
import { api, uploadImage } from '../../src/api/client';
import { area, compact, km } from '../../src/format';
import { useAuth } from '../../src/state/auth';
import { colors, fonts } from '../../src/theme';
import { Avatar, Button, Card, H1, H2, Progress, Row, Screen, Stat, T } from '../../src/ui';

interface Level { level: number; title: string; badge: string; color: string; requires: { xp: number; cells: number; distanceKm: number } }

export default function Profile() {
  const { me, refreshMe, signOut } = useAuth();
  const [levels, setLevels] = useState<Level[]>([]);
  const [achievements, setAchievements] = useState<any[]>([]);

  useFocusEffect(useCallback(() => {
    refreshMe();
    api<Level[]>('/me/levels').then(setLevels).catch(() => {});
    api('/me/achievements').then(setAchievements).catch(() => {});
  }, [refreshMe]));

  if (!me) return null;

  const pickAvatar = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    if (r.canceled) return;
    try {
      await uploadImage('/me/avatar', r.assets[0].uri);
      await refreshMe();
    } catch (e: any) {
      Alert.alert('Upload failed', e?.message ?? 'Try another image');
    }
  };

  const earned = achievements.filter((a) => a.earnedAt);

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <Pressable onPress={pickAvatar}>
          <Avatar uri={me.avatarUrl} name={me.username} color={me.color} size={96} />
          <View style={{ position: 'absolute', right: 0, bottom: 0, backgroundColor: colors.cyan, borderRadius: 14, padding: 5 }}>
            <Ionicons name="camera" size={14} color={colors.bg} />
          </View>
        </Pressable>
        <H1 style={{ textAlign: 'center' }}>{me.empireName}</H1>
        <T dim>@{me.username}</T>
        <Text style={{ fontFamily: fonts.displayBold, color: levels[me.level - 1]?.color ?? colors.cyan, letterSpacing: 2 }}>
          {me.levelBadge} {me.levelTitle.toUpperCase()}
        </Text>
      </View>

      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Stat label="Territories" value={compact(me.stats.cellsOwned)} icon="grid" color={me.color} />
        <Stat label="Empire area" value={area(me.stats.areaM2)} icon="expand" color={colors.purple} />
      </Row>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Stat label="Distance" value={km(me.stats.totalDistanceM, 1)} icon="footsteps" />
        <Stat label="Steps" value={compact(me.stats.totalSteps)} icon="walk" color={colors.lime} />
        <Stat label="Calories*" value={compact(me.stats.caloriesKcal)} icon="flame" color={colors.orange} />
      </Row>

      <Card>
        <H2>Empire levels</H2>
        {levels.map((l) => {
          const reached = me.level >= l.level;
          const current = me.level + 1 === l.level;
          return (
            <View key={l.level} style={{ gap: 4, opacity: reached || current ? 1 : 0.45 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T bold color={reached ? l.color : colors.text}>{l.badge} {l.title}</T>
                <T mute size={11}>{compact(l.requires.xp)} XP · {compact(l.requires.cells)} cells · {l.requires.distanceKm} km</T>
              </Row>
              {current && me.progress ? <Progress value={me.progress.overall} color={l.color} /> : null}
            </View>
          );
        })}
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>Badges ({earned.length}/{achievements.length})</H2>
          <Pressable onPress={() => router.push('/achievements')}><T color={colors.cyan} size={13}>All ›</T></Pressable>
        </Row>
        <Row gap={10} style={{ flexWrap: 'wrap' }}>
          {earned.slice(0, 10).map((a) => <Text key={a.key} style={{ fontSize: 28 }}>{a.badge}</Text>)}
          {earned.length === 0 && <T mute>Walk to unlock your first badge.</T>}
        </Row>
      </Card>

      <Button title="Share my empire" icon="share-social" variant="outline" onPress={() => Share.share({
        message: `I rule ${me.stats.cellsOwned} territories (${area(me.stats.areaM2)}) as ${me.levelTitle} of ${me.empireName} on Empire Walk. Walk the streets, claim the land!`,
      })} />
      <Button title="Empire shop" icon="storefront" variant="outline" color={colors.gold} onPress={() => router.push('/shop')} />
      <Button title="Settings & privacy" icon="settings" variant="outline" color={colors.textDim} onPress={() => router.push('/settings')} />
      <Button title="Sign out" variant="ghost" color={colors.danger} onPress={signOut} />
    </Screen>
  );
}
