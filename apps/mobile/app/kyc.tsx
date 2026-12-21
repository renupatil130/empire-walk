import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../src/api/client';
import { colors } from '../src/theme';
import { Button, Card, Input, Row, Screen, T } from '../src/ui';

export default function Kyc() {
  const [fullName, setFullName] = useState('');
  const [pan, setPan] = useState('');
  const [upiId, setUpiId] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <Screen>
      <Card title="For real-money payouts">
        <T dim size={13}>
          We need these details once to send gold and silver cash-outs to your bank via UPI. Your PAN is encrypted and only its last four
          digits are ever shown, including to our staff. One PAN and one UPI ID per account.
        </T>
        <Input label="Full name (as on PAN)" value={fullName} onChangeText={setFullName} autoCapitalize="words" />
        <Input label="PAN" value={pan} onChangeText={(t) => setPan(t.toUpperCase())} autoCapitalize="characters" maxLength={10} placeholder="ABCDE1234F" />
        <Input label="UPI ID" value={upiId} onChangeText={setUpiId} autoCapitalize="none" placeholder="name@okbank" />
        <Pressable onPress={() => setConsent(!consent)}>
          <Row gap={10} style={{ alignItems: 'flex-start' }}>
            <Ionicons name={consent ? 'checkbox' : 'square-outline'} size={22} color={colors.gold} />
            <T size={13} style={{ flex: 1 }}>I confirm these details are mine and agree that Empire Walk may use them to verify my identity, process payouts and meet tax obligations.</T>
          </Row>
        </Pressable>
        <Button title="Submit for verification" icon="shield-checkmark" loading={busy} disabled={!consent || !fullName || pan.length !== 10 || !upiId}
          onPress={async () => {
            setBusy(true);
            try {
              await api('/me/kyc', { method: 'PUT', body: { fullName, pan, upiId, consent: true } });
              Alert.alert('Submitted', 'We will verify your details shortly.');
              router.back();
            } catch (e: any) {
              Alert.alert('Verification', e?.message ?? 'Please check your details');
            } finally {
              setBusy(false);
            }
          }} />
      </Card>
      <View />
    </Screen>
  );
}
