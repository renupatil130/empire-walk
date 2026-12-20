import { useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { api } from '../../src/api/client';
import { ago } from '../../src/format';
import { Avatar, Button, Card, Empty, Input, Row, Screen, T } from '../../src/ui';

export default function Comments() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [items, setItems] = useState<any[]>([]);
  const [text, setText] = useState('');
  const load = useCallback(() => { api(`/posts/${id}/comments`).then(setItems).catch(() => {}); }, [id]);
  useEffect(load, [load]);

  return (
    <Screen>
      {items.length === 0 && <Empty icon="chatbubbles-outline" text="No comments yet." />}
      {items.map((c) => (
        <Card key={c.id}>
          <Row gap={10}>
            <Avatar uri={c.avatar_url} name={c.username} color={c.color} size={30} />
            <View style={{ flex: 1 }}><T bold size={13}>{c.username} <T mute size={11}>· {ago(c.created_at)}</T></T><T>{c.body}</T></View>
          </Row>
        </Card>
      ))}
      <Input placeholder="Say something nice" value={text} onChangeText={setText} maxLength={500} />
      <Button title="Comment" disabled={!text.trim()} onPress={async () => {
        await api(`/posts/${id}/comments`, { body: { body: text } });
        setText('');
        load();
      }} />
    </Screen>
  );
}
