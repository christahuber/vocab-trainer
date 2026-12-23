import { View } from 'react-native';
import { T } from './kit';
import { useColors } from './theme';

export function MemoryAid({ text }: { text: string | null | undefined }) {
  const c = useColors();
  if (!text) return null;
  return (
    <View style={{ borderLeftWidth: 3, borderColor: c.accent, paddingLeft: 12, gap: 2 }}>
      <T small bold color={c.accent}>Memory aid</T>
      <T>{text}</T>
    </View>
  );
}
