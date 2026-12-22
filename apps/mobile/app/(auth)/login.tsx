import Constants from 'expo-constants';
import * as Google from 'expo-auth-session/providers/google';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { api, ApiError } from '../../src/api/client';
import { useAuth } from '../../src/state/auth';
import { colors } from '../../src/theme';
import { Button, Card, H1, Input, Pill, Row, Screen, T } from '../../src/ui';

WebBrowser.maybeCompleteAuthSession();

type Method = 'email' | 'phone' | 'google';
type Pending = { kind: 'phone'; phone: string; code: string } | { kind: 'google'; idToken: string } | null;

const extra = (Constants.expoConfig?.extra ?? {}) as { phoneLogin?: boolean; googleLogin?: boolean };
/** Phone and Google sign-in appear only when they are configured for this build. */
const LOGIN = { phone: !!extra.phoneLogin, google: !!extra.googleLogin };

export default function Login() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const [register, setRegister] = useState(params.mode !== 'login');
  const [method, setMethod] = useState<Method>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('+91');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [username, setUsername] = useState('');
  const [empireName, setEmpireName] = useState('');
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);
  const { signIn } = useAuth();

  const [, googleRes, googlePrompt] = Google.useIdTokenAuthRequest({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_ID,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_ID,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_ID,
  });

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      Alert.alert('Hmm', e instanceof ApiError ? e.message : 'Something went wrong. Check your connection.');
    } finally {
      setBusy(false);
    }
  };

  const finish = async (r: any, next: Pending) => {
    if (r.needsProfile) {
      setPending(next);
      if (r.suggestedName && !empireName) setEmpireName(`${r.suggestedName}'s Empire`);
      return;
    }
    await signIn(r);
  };

  useEffect(() => {
    if (googleRes?.type === 'success') {
      const idToken = googleRes.params.id_token;
      run(async () => finish(await api('/auth/google', { body: { idToken }, auth: false }), { kind: 'google', idToken }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleRes]);

  const profileFields = (
    <>
      <Input label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" placeholder="street_conqueror" />
      <Input label="Empire name" value={empireName} onChangeText={setEmpireName} placeholder="The Northern Dominion" />
    </>
  );

  if (pending) {
    return (
      <Screen>
        <H1>Name your empire</H1>
        <T dim>Choose how other players will see you on the map.</T>
        <Card>{profileFields}</Card>
        <Button title="Claim my land" loading={busy} onPress={() => run(async () => {
          const body = { username, empireName };
          const r = pending.kind === 'phone'
            ? await api('/auth/otp/verify', { body: { phone: pending.phone, code: pending.code, ...body }, auth: false })
            : await api('/auth/google', { body: { idToken: pending.idToken, ...body }, auth: false });
          await finish(r, pending);
        })} />
      </Screen>
    );
  }

  return (
    <Screen>
      <H1>{register ? 'Found your empire' : 'Welcome back, ruler'}</H1>
      {(LOGIN.phone || LOGIN.google) && (
        <Row>
          <Pill label="Email" active={method === 'email'} onPress={() => setMethod('email')} />
          {LOGIN.phone && <Pill label="Phone" active={method === 'phone'} onPress={() => setMethod('phone')} />}
          {LOGIN.google && <Pill label="Google" active={method === 'google'} onPress={() => setMethod('google')} />}
        </Row>
      )}

      {method === 'email' && (
        <Card>
          <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
          <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry placeholder={register ? 'At least 8 characters' : ''} />
          {register && profileFields}
          <Button title={register ? 'Create account' : 'Sign in'} loading={busy} onPress={() => run(async () => {
            const r = register
              ? await api('/auth/register', { body: { email, password, username, empireName }, auth: false })
              : await api('/auth/login', { body: { email, password }, auth: false });
            await signIn(r);
          })} />
        </Card>
      )}

      {method === 'phone' && (
        <Card>
          <Input label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          {codeSent && <Input label="6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />}
          <Button
            title={codeSent ? 'Verify' : 'Send code'}
            loading={busy}
            onPress={() => run(async () => {
              if (!codeSent) {
                await api('/auth/otp/request', { body: { phone }, auth: false });
                setCodeSent(true);
              } else {
                const r = await api('/auth/otp/verify', { body: { phone, code }, auth: false });
                await finish(r, { kind: 'phone', phone, code });
              }
            })}
          />
        </Card>
      )}

      {method === 'google' && (
        <Card>
          <T dim>Use your Google account. New players will pick a username next.</T>
          <Button title="Continue with Google" icon="logo-google" color={colors.text} onPress={() => googlePrompt()} loading={busy} />
        </Card>
      )}

      <View style={{ alignItems: 'center' }}>
        <Pill label={register ? 'Already have an account? Sign in' : 'New here? Create an empire'} onPress={() => setRegister(!register)} />
      </View>
    </Screen>
  );
}
