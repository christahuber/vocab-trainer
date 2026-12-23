import { useState } from 'react';
import { View } from 'react-native';
import { emptyConjugation, LIMITS, PERSONS } from '../lib/types';
import type { CardContent, Tense } from '../lib/types';
import { PERSON_NAMES, TENSE_NAMES } from './conjugation';
import { Button, Field, T } from './kit';

const split = (text: string) => text.split(/[;\n]/).map((s) => s.trim()).filter(Boolean);

export function CardForm({ value, onChange }: { value: CardContent; onChange: (value: CardContent) => void }) {
  const set = (change: Partial<CardContent>) => onChange({ ...value, ...change });
  // Kept as typed, so a trailing separator isn't removed while typing.
  const [alsoItalian, setAlsoItalian] = useState(value.accepted_italian.join('; '));
  const [alsoEnglish, setAlsoEnglish] = useState(value.accepted_english.join('; '));
  const verb = value.conjugation;
  return (
    <View style={{ gap: 14 }}>
      <Field label="Italian" value={value.italian} onChangeText={(italian) => set({ italian })} maxLength={LIMITS.word}
        lang="it" autoCapitalize="none" autoCorrect={false} hint="Give nouns their article, such as il cane." />
      <Field label="English" value={value.english} onChangeText={(english) => set({ english })} maxLength={LIMITS.word}
        lang="en" autoCapitalize="none" autoCorrect={false} />
      <Field label="German" value={value.german} onChangeText={(german) => set({ german })} lang="de" autoCapitalize="none" autoCorrect={false} />
      <Field label="Example in Italian" value={value.example_it} onChangeText={(example_it) => set({ example_it })} lang="it" multiline />
      <Field label="Example in English" value={value.example_en} onChangeText={(example_en) => set({ example_en })} lang="en" multiline />
      <Field label="Also accept in Italian" value={alsoItalian} autoCapitalize="none" autoCorrect={false} lang="it"
        onChangeText={(text) => { setAlsoItalian(text); set({ accepted_italian: split(text) }); }} hint="Separate several answers with a semicolon." />
      <Field label="Also accept in English" value={alsoEnglish} autoCapitalize="none" autoCorrect={false} lang="en"
        onChangeText={(text) => { setAlsoEnglish(text); set({ accepted_english: split(text) }); }} />
      <Field label="Note" value={value.note} onChangeText={(note) => set({ note })} />
      <Field label="Memory aid" value={value.mnemonic ?? ''} onChangeText={(mnemonic) => set({ mnemonic })} multiline />
      {verb ? (
        <View style={{ gap: 14 }}>
          {(Object.keys(TENSE_NAMES) as Tense[]).map((tense) => (
            <View key={tense} style={{ gap: 8 }}>
              <T bold>{TENSE_NAMES[tense]}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {PERSONS.map((person) => (
                  <View key={person} style={{ flexGrow: 1, flexBasis: 150 }}>
                    <Field label={PERSON_NAMES[person]} value={verb[tense][person]} lang="it" autoCapitalize="none" autoCorrect={false}
                      accessibilityLabel={`${TENSE_NAMES[tense]}, ${PERSON_NAMES[person]}`}
                      onChangeText={(form) => set({ conjugation: { ...verb, [tense]: { ...verb[tense], [person]: form } } })} />
                  </View>
                ))}
              </View>
            </View>
          ))}
          <Button kind="plain" label="Remove conjugation" onPress={() => set({ conjugation: null })} />
        </View>
      ) : (
        <Button kind="soft" label="Add verb conjugation" onPress={() => set({ conjugation: emptyConjugation() })} />
      )}
    </View>
  );
}
