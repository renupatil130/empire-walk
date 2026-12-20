import { EMPIRE_COLORS } from '@empire/shared';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, Switch, View } from 'react-native';
import { api } from '../../src/api/client';
import { reconnectRealtime } from '../../src/realtime';
import { useAuth } from '../../src/state/auth';
import { colors } from '../../src/theme';
import { Button, Card, H2, Input, Row, Screen, T } from '../../src/ui';

export default function CreateGroup() {
  const { refreshMe } = useAuth();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setPublic] = useState(true);
  const [color, setColor] = useState<string>(EMPIRE_COLORS[2]);
  const [busy, setBusy] = useState(false);

  return (
    <Screen>
      <Card>
        <Input label="Group name" value={name} onChangeText={setName} placeholder="The Dawn Striders" maxLength={40} />
        <Input label="Motto (optional)" value={description} onChangeText={setDescription} placeholder="We walk at sunrise" maxLength={280} />
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}><T bold>Public group</T><T dim size={12}>Anyone nearby can discover and join</T></View>
          <Switch value={isPublic} onValueChange={setPublic} trackColor={{ true: colors.cyan, false: colors.border }} />
        </Row>
      </Card>
      <H2>Banner colour</H2>
      <Row gap={10} style={{ flexWrap: 'wrap' }}>
        {EMPIRE_COLORS.map((c) => (
          <Pressable key={c} onPress={() => setColor(c)} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: c, borderWidth: 3, borderColor: color === c ? colors.text : 'transparent' }} />
        ))}
      </Row>
      <T mute size={12}>Your group's rough home area (~5 km²) is used so nearby players can find it. Exact location is never stored.</T>
      <Button title="Found group" icon="flag" color={color} loading={busy} onPress={async () => {
        setBusy(true);
        try {
          const pos = await Location.getLastKnownPositionAsync().catch(() => null);
          const g = await api('/groups', { body: { name, description: description || undefined, isPublic, color, home: pos ? { lat: pos.coords.latitude, lng: pos.coords.longitude } : undefined } });
          await refreshMe();
          reconnectRealtime();
          router.replace(`/group/${g.id}`);
        } catch (e: any) {
          Alert.alert('Could not create group', e?.message ?? 'Try another name');
        } finally {
          setBusy(false);
        }
      }} />
    </Screen>
  );
}
