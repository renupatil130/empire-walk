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
import { Backdrop, Eyebrow, Row, T } from '../../../src/ui';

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
          <View style={{ paddingHorizontal: 24, paddingVertical: 2, maxWidth: '88%' }}>
            <Text style={{ fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: colors.textDim, textAlign: 'center' }}>{m.body}</Text>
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
          {!mine && <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.textDim, marginLeft: 4 }}>{m.user?.empireName}</Text>}
          <View style={{
            backgroundColor: m.kind === 'rally' ? 'transparent' : mine ? colors.mineBubble : colors.surface, borderWidth: m.kind === 'rally' ? 1 : 0,
            borderColor: colors.text, paddingHorizontal: 14, paddingVertical: 10,
            borderRadius: 20, borderBottomRightRadius: mine ? 6 : 20, borderBottomLeftRadius: mine ? 20 : 6,
          }}>
            {m.kind === 'rally' && (
              <Row gap={6} style={{ marginBottom: 4 }}>
                <Ionicons name="flag-outline" size={13} color={colors.text} />
                <Eyebrow style={{ color: colors.text }}>Rally point</Eyebrow>
              </Row>
            )}
            <T color={m.hidden ? colors.textMute : mine && m.kind !== 'rally' ? colors.mineText : colors.text}>{m.body}</T>
            {m.kind === 'rally' && m.payload?.lat && (
              <Pressable onPress={() => Linking.openURL(Platform.OS === 'ios'
                ? `http://maps.apple.com/?daddr=${m.payload.lat},${m.payload.lng}&dirflg=w`
                : `https://www.google.com/maps/dir/?api=1&destination=${m.payload.lat},${m.payload.lng}&travelmode=walking`)}>
                <T size={13} style={{ textDecorationLine: 'underline', marginTop: 4 }}>Walking directions</T>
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
        <Row gap={8} style={{ paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.surface }}>
          <Ionicons name="flag-outline" size={14} color={colors.text} />
          <T size={12} style={{ flex: 1 }}>Rally point set at your location. Your message becomes its name. Pick a public place.</T>
        </Row>
      )}
      <Row gap={8} style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 10), backgroundColor: colors.bg }}>
        <Pressable onPress={pinRally} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: rally ? colors.text : colors.surface }}>
          <Ionicons name="flag-outline" size={18} color={rally ? colors.bg : colors.text} />
        </Pressable>
        <TextInput
          value={text} onChangeText={setText} placeholder={rally ? 'Name the rally point…' : 'Speak to your alliance…'} placeholderTextColor={colors.textMute}
          multiline maxLength={1000}
          style={{ flex: 1, minHeight: 44, maxHeight: 110, color: colors.text, fontFamily: fonts.body, fontSize: 15, backgroundColor: colors.surface,
            borderRadius: 22, paddingHorizontal: 16, paddingVertical: 12 }}
        />
        <Pressable onPress={send} disabled={!text.trim() || sending} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center', opacity: text.trim() ? 1 : 0.3 }}>
          <Ionicons name="arrow-up" size={20} color={colors.bg} />
        </Pressable>
      </Row>
    </KeyboardAvoidingView>
  );
}
