import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SystemUI from 'expo-system-ui';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Appearance } from 'react-native';
import { applyScheme, colors, Scheme } from '../theme';

export type ThemePref = 'system' | 'light' | 'dark';
const KEY = 'ew.theme';

const Ctx = createContext<{ scheme: Scheme; pref: ThemePref; setPref: (p: ThemePref) => void }>({ scheme: 'dark', pref: 'system', setPref: () => {} });
export const useTheme = () => useContext(Ctx);

const resolve = (p: ThemePref): Scheme => (p === 'system' ? (Appearance.getColorScheme() === 'light' ? 'light' : 'dark') : p);

/**
 * Applies light (neon orange on beige-white) or dark (neon orange on black) and re-mounts the
 * tree when it changes, so every screen re-reads the palette. Follows the phone by default.
 */
export function ThemeProvider({ children }: { children: (scheme: Scheme) => React.ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>('system');
  const [scheme, setScheme] = useState<Scheme>(() => {
    const s = resolve('system');
    applyScheme(s);
    return s;
  });

  const update = useCallback((p: ThemePref) => {
    const s = resolve(p);
    applyScheme(s);
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {});
    setScheme(s);
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => {
      const p = (v === 'light' || v === 'dark' || v === 'system' ? v : 'system') as ThemePref;
      setPrefState(p);
      update(p);
    });
  }, [update]);

  useEffect(() => {
    const sub = Appearance.addChangeListener(() => { if (pref === 'system') update('system'); });
    return () => sub.remove();
  }, [pref, update]);

  const setPref = (p: ThemePref) => {
    setPrefState(p);
    AsyncStorage.setItem(KEY, p).catch(() => {});
    update(p);
  };

  return <Ctx.Provider value={{ scheme, pref, setPref }}>{children(scheme)}</Ctx.Provider>;
}
