import { Ionicons } from '@expo/vector-icons';
import type { ChatMessage } from '@empire/shared';
import * as Location from 'expo-location';
import { useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../../src/api/client';
import { Crest } from '../../../src/components/heraldry';
import { onRealtime } from '../../../src/realtime';
import { useAuth } from '../../../src/state/auth';
import { colors, fonts } from '../../../src/theme';
import { Backdrop, Button, Row, T } from '../../../src/ui';

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function WarCouncil() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [rally, setRally] = useState<{ lat: number; lng: number } | null>(null);
  const [sending, setSending] = useState(false);
  const list = useRef<FlatList<ChatMessage>>(null);

  const markRead = useCallback(() => { api(`/groups/${id}/messages/read`, { body: {} }).catch(() => {}); }, [id]);

  useEffect(() => {
    api<ChatMessage[]>(`/groups/${id}/messages?limit=60`).then((m) => { setMessages(m); markRead(); }).catch((e) => Alert.alert('War Council', e?.message));
    const off1 = onRealtime('chat:message', (m) => {
      if (m.groupId !== id) return;
      setMessages((ms) => (ms.some((x) => x.id === m.id) ? ms : [...ms, m]));
      markRead();
    });
    const off2 = onRealtime('chat:deleted', (e) => {
      if (e.groupId === id) setMessages((ms) => ms.map((m) => (m.id === e.id ? { ...m, hidden: true, body: '[message removed]' } : m)));
    });
    return () => { off1(); off2(); };
  }, [id, markRead]);

  const loadOlder = async () => {
    if (!messages.length) return;
    const older = await api<ChatMessage[]>(`/groups/${id}/messages?limit=40&before=${encodeURIComponent(messages[0].createdAt)}`).catch(() => []);
    if (older.length) setMessages((ms) => [...older, ...ms]);
  };

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    try {
      const m = await api<ChatMessage>(`/groups/${id}/messages`, {
        body: rally ? { body, rally: { ...rally, label: body.slice(0, 80) } } : { body },
      });
      setMessages((ms) => (ms.some((x) => x.id === m.id) ? ms : [...ms, m]));
      setText('');
      setRally(null);
    } catch (e: any) {
      Alert.alert('Not sent', e?.message ?? 'Try again');
    } finally {
      setSending(false);
    }
  };

  const pinRally = async () => {
    if (rally) return setRally(null);
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
    if (!pos) return Alert.alert('Rally point', 'Location is needed to set a rally point.');
    setRally({ lat: pos.coords.latitude, lng: pos.coords.longitude });
  };

  const onLong = (m: ChatMessage) => {
    if (m.kind === 'system' || m.hidden) return;
    const mineMsg = m.user?.id === me?.id;
    const act = async (choice: 'delete' | 'report') => {
      try {
        if (choice === 'delete') await api(`/groups/${id}/messages/${m.id}`, { method: 'DELETE' });
        else { await api('/reports', { body: { targetMessageId: m.id, reason: 'inappropriate' } }); Alert.alert('Reported', 'Moderators will review it.'); }
      } catch (e: any) { Alert.alert('Message', e?.message); }
    };
    const options = mineMsg ? ['Remove message', 'Cancel'] : ['Report message', 'Remove (leader)', 'Cancel'];
    const handle = (i: number) => {
      if (mineMsg && i === 0) act('delete');
      if (!mineMsg && i === 0) act('report');
      if (!mineMsg && i === 1) act('delete');
    };
    if (Platform.OS === 'ios') ActionSheetIOS.showActionSheetWithOptions({ options, cancelButtonIndex: options.length - 1, destructiveButtonIndex: 0 }, handle);
    else Alert.alert('Message', undefined, options.slice(0, -1).map((o, i) => ({ text: o, onPress: () => handle(i) })).concat([{ text: 'Cancel', onPress: () => {} }]));
  };

  const render = ({ item: m }: { item: ChatMessage }) => {
    if (m.kind === 'system') {
      return (
        <View style={{ alignItems: 'center', marginVertical: 8 }}>
          <View style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: colors.goldDark, backgroundColor: colors.systemBanner }}>
            <Text style={{ fontFamily: fonts.heading, fontSize: 12, color: colors.goldLight, textAlign: 'center', letterSpacing: 0.4 }}>{m.body}</Text>
          </View>
          <T mute size={10}>{time(m.createdAt)}</T>
        </View>
      );
    }
    const mine = m.user?.id === me?.id;
    return (
      <Pressable onLongPress={() => onLong(m)} style={{ flexDirection: mine ? 'row-reverse' : 'row', alignItems: 'flex-end', gap: 8, marginVertical: 4 }}>
        {!mine && <Crest crest={m.user?.crest} fallbackColor={m.user?.color} size={26} />}
        <View style={{ maxWidth: '78%', gap: 3 }}>
          {!mine && <Text style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: m.user?.color ?? colors.textDim }}>{m.user?.empireName}</Text>}
          <View style={{
            backgroundColor: m.kind === 'rally' ? colors.rallyBg : mine ? colors.mineBubble : colors.surface, borderWidth: 1,
            borderColor: m.kind === 'rally' ? colors.gold : mine ? colors.goldDeep : colors.border, paddingHorizontal: 12, paddingVertical: 8,
            borderRadius: 14, borderBottomRightRadius: mine ? 2 : 14, borderBottomLeftRadius: mine ? 14 : 2,
          }}>
            {m.kind === 'rally' && (
              <Row gap={6} style={{ marginBottom: 4 }}>
                <Ionicons name="flag" size={14} color={colors.gold} />
                <Text style={{ fontFamily: fonts.displayBold, fontSize: 11, color: colors.goldLight, letterSpacing: 1 }}>RALLY POINT</Text>
              </Row>
            )}
            <T color={m.hidden ? colors.textMute : colors.text}>{m.body}</T>
            {m.kind === 'rally' && m.payload?.lat && (
              <Pressable onPress={() => Linking.openURL(Platform.OS === 'ios'
                ? `http://maps.apple.com/?daddr=${m.payload.lat},${m.payload.lng}&dirflg=w`
                : `https://www.google.com/maps/dir/?api=1&destination=${m.payload.lat},${m.payload.lng}&travelmode=walking`)}>
                <T color={colors.gold} size={12}>Get walking directions ›</T>
              </Pressable>
            )}
          </View>
          <T mute size={10} style={{ textAlign: mine ? 'right' : 'left' }}>{time(m.createdAt)}</T>
        </View>
      </Pressable>
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Backdrop />
      <FlatList
        ref={list}
        data={messages}
        keyExtractor={(m) => m.id}
        renderItem={render}
        contentContainerStyle={{ padding: 12, paddingBottom: 8 }}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
        onRefresh={loadOlder}
        refreshing={false}
        ListEmptyComponent={<T dim style={{ textAlign: 'center', marginTop: 40 }}>Plan your next conquest. Everyone in the alliance sees this council.</T>}
      />
      {rally && (
        <Row gap={6} style={{ paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.rallyBg, borderTopWidth: 1, borderColor: colors.gold }}>
          <Ionicons name="flag" size={14} color={colors.gold} />
          <T size={12} style={{ flex: 1 }}>Rally point set at your location. Your message becomes its name. Pick a public place.</T>
        </Row>
      )}
      <Row gap={8} style={{ padding: 10, paddingBottom: Math.max(insets.bottom, 10), borderTopWidth: 1, borderColor: colors.goldDark, backgroundColor: colors.bar }}>
        <Pressable onPress={pinRally} style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 10, borderColor: rally ? colors.gold : colors.goldDark, backgroundColor: rally ? colors.rallyBg : 'transparent' }}>
          <Ionicons name="flag" size={18} color={colors.gold} />
        </Pressable>
        <TextInput
          value={text} onChangeText={setText} placeholder={rally ? 'Name the rally point…' : 'Speak to your alliance…'} placeholderTextColor={colors.textMute}
          multiline maxLength={1000}
          style={{ flex: 1, minHeight: 42, maxHeight: 110, color: colors.text, fontFamily: fonts.bodyMedium, fontSize: 15, backgroundColor: colors.inset,
            borderWidth: 1, borderColor: colors.goldDark, borderRadius: 3, paddingHorizontal: 12, paddingVertical: 10 }}
        />
        <Button title="Send" size="sm" onPress={send} loading={sending} disabled={!text.trim()} />
      </Row>
    </KeyboardAvoidingView>
  );
}
