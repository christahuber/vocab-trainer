import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import type { ComponentRef, ReactNode, Ref } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import type { StyleProp, TextInputProps, TextStyle, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sans, serif, useColors } from './theme';
import { useKeyboardHeight } from './use-keyboard-height';

/** After a reload there is no history, so go home. */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export function Screen({ title, back = true, action, children, footer, page }: {
  title: string; back?: boolean; action?: ReactNode; children: ReactNode; footer?: ReactNode;
  /** Scrolls back to the top when this changes. */
  page?: string;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const bottom = keyboard ? 0 : insets.bottom;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [page]);
  const column: ViewStyle = { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18 };
  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingTop: insets.top, paddingBottom: keyboard }}>
      <View style={[column, { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 60 }]}>
        {back && (
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => goBack()}
            style={{ width: 44, height: 44, marginLeft: -12, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 32, lineHeight: 36, color: c.accent }}>‹</Text>
          </Pressable>
        )}
        <Text accessibilityRole="header" numberOfLines={1}
          style={{ flex: 1, fontFamily: serif, fontSize: 26, fontWeight: '600', color: c.text }}>{title}</Text>
        {action}
      </View>
      <ScrollView ref={scroll} style={{ flex: 1 }} keyboardShouldPersistTaps="handled"
        contentContainerStyle={[column, { paddingTop: 6, paddingBottom: 32 + bottom, gap: 16 }]}>
        {children}
      </ScrollView>
      {footer && (
        <View style={{ borderTopWidth: 1, borderColor: c.line, backgroundColor: c.surface }}>
          <View style={[column, { paddingTop: 12, paddingBottom: 12 + bottom }]}>{footer}</View>
        </View>
      )}
    </View>
  );
}

export function T({ children, muted, small, bold, word, color, style, live }: {
  children: ReactNode; muted?: boolean; small?: boolean; bold?: boolean; word?: boolean; color?: string;
  style?: StyleProp<TextStyle>; live?: boolean;
}) {
  const c = useColors();
  return (
    <Text aria-live={live ? 'polite' : undefined} style={[{
      fontFamily: word ? serif : sans, fontSize: small ? 14 : 16, lineHeight: small ? 20 : 23,
      fontWeight: bold ? '600' : '400', color: color ?? (muted ? c.muted : c.text),
    }, style]}>{children}</Text>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  const c = useColors();
  return <Text accessibilityRole="header" aria-level={2} style={{ fontFamily: sans, fontSize: 17, fontWeight: '600', color: c.text, marginTop: 8 }}>{children}</Text>;
}

export function Button({ label, onPress, kind = 'main', disabled, busy, style, grow }: {
  label: string; onPress: () => void; kind?: 'main' | 'soft' | 'plain' | 'danger' | 'right' | 'wrong';
  disabled?: boolean; busy?: boolean; style?: StyleProp<ViewStyle>; grow?: boolean;
}) {
  const c = useColors();
  const look = {
    main: [c.accent, c.onAccent], soft: [c.accentSoft, c.accent], plain: ['transparent', c.accent],
    danger: [c.wrongSoft, c.wrong], right: [c.rightSoft, c.right], wrong: [c.wrongSoft, c.wrong],
  }[kind] as [string, string];
  const off = disabled || busy;
  return (
    <Pressable accessibilityRole="button" disabled={off} onPress={onPress} aria-busy={busy}
      style={({ pressed }) => [{
        minHeight: 48, paddingHorizontal: kind === 'plain' ? 8 : 18, paddingVertical: 10, borderRadius: 12,
        alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8,
        backgroundColor: look[0], opacity: off ? 0.5 : pressed ? 0.75 : 1, flexGrow: grow ? 1 : undefined, flexBasis: grow ? 0 : undefined,
      }, style]}>
      {busy && <ActivityIndicator size="small" color={look[1]} />}
      <Text style={{ fontFamily: sans, fontSize: 16, fontWeight: '600', color: look[1], textAlign: 'center' }}>{label}</Text>
    </Pressable>
  );
}

/** Asks once more, in place, before doing something that loses data. */
export function ConfirmButton({ label, question, confirm, onConfirm }: {
  label: string; question: string; confirm: string; onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button kind="danger" label={label} onPress={() => setAsking(true)} />;
  return (
    <Panel>
      <T live>{question}</T>
      <Row>
        <Button grow kind="soft" label="Cancel" onPress={() => setAsking(false)} />
        <Button grow kind="danger" label={confirm} onPress={() => { setAsking(false); onConfirm(); }} />
      </Row>
    </Panel>
  );
}

export function Panel({ children, tone, style }: {
  children: ReactNode; tone?: 'right' | 'close' | 'wrong' | 'accent'; style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const fill = tone ? { right: c.rightSoft, close: c.closeSoft, wrong: c.wrongSoft, accent: c.accentSoft }[tone] : c.surface;
  return (
    <View style={[{ backgroundColor: fill, borderRadius: 16, padding: 16, gap: 12, borderWidth: tone ? 0 : 1, borderColor: c.line }, style]}>
      {children}
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', gap: 10, alignItems: 'center' }, style]}>{children}</View>;
}

export function Field({ label, hint, ref, style, ...input }: TextInputProps & {
  label: string; hint?: string; ref?: Ref<ComponentRef<typeof TextInput>>;
  /** The language being typed, for spell checking and screen readers in browsers. */
  lang?: string;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <T small bold>{label}</T>
      <TextInput ref={ref} accessibilityLabel={label} placeholderTextColor={c.muted} {...input}
        // 16px or more, so iPhones don't zoom in when typing starts.
        style={[{
          fontFamily: sans, fontSize: 17, color: c.text, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line,
          borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: input.multiline ? 84 : 48,
        }, style]} />
      {hint && <T small muted>{hint}</T>}
    </View>
  );
}

export function Choice<V extends string>({ label, options, value, onChange }: {
  label: string; options: readonly { value: V; label: string }[]; value: V; onChange: (value: V) => void;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <T small bold>{label}</T>
      <View role="radiogroup" aria-label={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((option) => {
          const on = option.value === value;
          return (
            <Pressable key={option.value} role="radio" aria-checked={on} onPress={() => onChange(option.value)}
              style={{
                minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22, borderWidth: 1,
                borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accentSoft : c.surface,
              }}>
              <T bold={on} color={on ? c.accent : c.text}>{option.label}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function LinkRow({ title, detail, trailing, onPress, word }: {
  title: string; detail?: string; trailing?: string; onPress: () => void; word?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({
      flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 10, paddingHorizontal: 16,
      backgroundColor: pressed ? c.sunken : c.surface,
    })}>
      <View style={{ flex: 1, gap: 1 }}>
        <T bold word={word} style={{ fontSize: 18 }}>{title}</T>
        {detail ? <T small muted>{detail}</T> : null}
      </View>
      {trailing ? <T small color={c.muted}>{trailing}</T> : null}
      <Text aria-hidden style={{ fontSize: 22, color: c.muted }}>›</Text>
    </Pressable>
  );
}

export function List({ children }: { children: ReactNode[] }) {
  const c = useColors();
  return (
    <View style={{ borderRadius: 16, borderWidth: 1, borderColor: c.line, overflow: 'hidden', backgroundColor: c.line, gap: 1 }}>{children}</View>
  );
}
