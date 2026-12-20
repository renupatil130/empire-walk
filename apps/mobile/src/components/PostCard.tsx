import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Share } from 'react-native';
import { api } from '../api/client';
import type { Post } from '../api/types';
import { ago } from '../format';
import { colors } from '../theme';
import { Avatar, Card, Row, T } from '../ui';

const KIND_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  achievement: 'medal', expansion: 'expand', level_up: 'trending-up', session: 'walk', text: 'chatbubble-ellipses',
};

export function PostCard({ post }: { post: Post }) {
  const [liked, setLiked] = useState(post.liked);
  const [likes, setLikes] = useState(post.likes);

  const toggleLike = async () => {
    const next = !liked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    await api(`/posts/${post.id}/like`, { method: next ? 'POST' : 'DELETE' }).catch(() => {
      setLiked(!next);
      setLikes((n) => n + (next ? -1 : 1));
    });
  };

  return (
    <Card accent={post.kind === 'level_up' ? colors.gold : undefined}>
      <Row gap={10}>
        <Pressable onPress={() => router.push(`/user/${post.user_id}`)}>
          <Avatar uri={post.avatar_url} name={post.username} color={post.color} size={36} />
        </Pressable>
        <Row gap={4} style={{ flex: 1 }}>
          <T bold>{post.empire_name}</T>
          <T mute size={12}>· {ago(post.created_at)}</T>
        </Row>
        <Ionicons name={KIND_ICON[post.kind] ?? 'sparkles'} size={18} color={post.color} />
      </Row>
      <T>{post.body}</T>
      <Row gap={20}>
        <Pressable onPress={toggleLike} hitSlop={8}>
          <Row gap={6}><Ionicons name={liked ? 'heart' : 'heart-outline'} size={18} color={liked ? colors.magenta : colors.textDim} /><T dim size={13}>{likes}</T></Row>
        </Pressable>
        <Pressable onPress={() => router.push(`/post/${post.id}`)} hitSlop={8}>
          <Row gap={6}><Ionicons name="chatbubble-outline" size={17} color={colors.textDim} /><T dim size={13}>{post.comments}</T></Row>
        </Pressable>
        <Pressable onPress={() => Share.share({ message: `${post.empire_name} on Empire Walk: ${post.body}` })} hitSlop={8}>
          <Ionicons name="share-social-outline" size={18} color={colors.textDim} />
        </Pressable>
      </Row>
    </Card>
  );
}
