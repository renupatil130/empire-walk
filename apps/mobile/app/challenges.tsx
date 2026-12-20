import React, { useEffect, useState } from 'react';
import { api } from '../src/api/client';
import type { Challenge } from '../src/api/types';
import { ChallengeRow } from '../src/components/ChallengeRow';
import { Card, H2, Loading, Screen } from '../src/ui';

export default function Challenges() {
  const [items, setItems] = useState<Challenge[] | null>(null);
  useEffect(() => { api<Challenge[]>('/challenges').then(setItems).catch(() => setItems([])); }, []);
  if (!items) return <Screen><Loading /></Screen>;
  const groups: [string, Challenge[]][] = [
    ['Daily', items.filter((c) => c.period === 'daily')],
    ['Weekly', items.filter((c) => c.period === 'weekly')],
    ['Special', items.filter((c) => c.period === 'special')],
  ];
  return (
    <Screen>
      {groups.filter(([, l]) => l.length).map(([title, list]) => (
        <Card key={title}>
          <H2>{title}</H2>
          {list.map((c) => <ChallengeRow key={c.id} c={c} />)}
        </Card>
      ))}
    </Screen>
  );
}
