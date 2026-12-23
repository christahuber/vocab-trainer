import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { start, useStatus } from '../data/app';
import { Screen, T } from '../ui/kit';
import { SignInForm } from '../ui/sign-in-form';
import { useColors } from '../ui/theme';

export default function Layout() {
  const { account } = useStatus();
  const c = useColors();
  useEffect(() => { void start(); }, []);
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <StatusBar style="auto" />
      {account === 'loading' && <ActivityIndicator accessibilityLabel="Loading" color={c.accent} style={{ flex: 1 }} />}
      {account === 'broken' && (
        <Screen title="Vocab trainer" back={false}>
          <T>This browser won't let the app store words on this device. Private browsing can cause that. Open the app in a normal window and try again.</T>
        </Screen>
      )}
      {account === 'signed-out' && (
        <Screen title="Vocab trainer" back={false}>
          <T muted>Sign in to get your Italian words on this device. After that, you can practise offline too.</T>
          <SignInForm />
        </Screen>
      )}
      {account === 'ready' && (
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.page } }} />
      )}
    </View>
  );
}
