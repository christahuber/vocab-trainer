import { View } from 'react-native';
import { PERSONS } from '../lib/types';
import type { Conjugation, Person, Tense } from '../lib/types';
import { T } from './kit';
import { useColors } from './theme';

export const TENSE_NAMES: Record<Tense, string> = {
  presente: 'Presente',
  passato_prossimo: 'Passato prossimo',
  congiuntivo_presente: 'Congiuntivo presente',
};
export const PERSON_NAMES: Record<Person, string> = {
  io: 'io', tu: 'tu', lui_lei: 'lui/lei', noi: 'noi', voi: 'voi', loro: 'loro',
};

export function ConjugationTable({ conjugation }: { conjugation: Conjugation }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18 }}>
      {(Object.keys(TENSE_NAMES) as Tense[]).map((tense) => (
        <View key={tense} style={{ flexGrow: 1, flexBasis: 180, gap: 3 }}>
          <T small bold color={c.accent}>{TENSE_NAMES[tense]}</T>
          {PERSONS.map((person) => (
            <View key={person} style={{ flexDirection: 'row', gap: 8 }}>
              <T small muted style={{ width: 52 }}>{PERSON_NAMES[person]}</T>
              <T small word style={{ flex: 1, fontSize: 16 }}>{conjugation[tense][person] || '–'}</T>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
