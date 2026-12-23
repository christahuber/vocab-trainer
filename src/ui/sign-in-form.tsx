import { useState } from 'react';
import { signIn } from '../data/app';
import { Button, Field, T } from './kit';
import { useColors } from './theme';

export function SignInForm({ onDone }: { onDone?: () => void }) {
  const c = useColors();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function submit() {
    if (busy) return;
    if (!email.trim() || !password) return setProblem('Enter your email and password.');
    setBusy(true);
    setProblem(null);
    try {
      const error = await signIn(email, password);
      if (error) setProblem(error);
      else onDone?.();
    } catch (error) {
      console.error(error);
      setProblem('Signing in failed. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Field label="Email" value={email} onChangeText={setEmail} inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect={false} />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" onSubmitEditing={submit} />
      {problem && <T live color={c.wrong}>{problem}</T>}
      <Button label="Sign in" onPress={submit} busy={busy} />
    </>
  );
}
