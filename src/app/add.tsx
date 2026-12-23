import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { library, useLibrary, useStatus } from '../data/app';
import { editDraft, loadDrafts, lookUp, lookUpAgain, removeDrafts, useDrafts } from '../data/drafts';
import type { Draft } from '../data/drafts';
import type { LookupLanguage } from '../data/supabase';
import { contentProblem } from '../lib/content';
import { count } from '../lib/format';
import { CardForm } from '../ui/card-form';
import { ConjugationTable } from '../ui/conjugation';
import { Button, Choice, Field, Heading, Panel, Row, Screen, T } from '../ui/kit';
import { useColors } from '../ui/theme';

const MAX_WORDS = 20;
const LANGUAGES = [
  { value: 'auto', label: 'Any' }, { value: 'it', label: 'Italian' }, { value: 'en', label: 'English' }, { value: 'de', label: 'German' },
] as const satisfies readonly { value: LookupLanguage; label: string }[];

export default function AddWords() {
  const { deck: deckId } = useLocalSearchParams<{ deck: string }>();
  const { decks } = useLibrary();
  const { sync } = useStatus();
  const c = useColors();
  const [text, setText] = useState('');
  const [language, setLanguage] = useState<LookupLanguage>('auto');
  const drafts = useDrafts().filter((d) => d.deckId === deckId);
  useEffect(() => { void loadDrafts(); }, []);
  if (!decks.some((d) => d.id === deckId)) return <Redirect href="/" />;

  const words = [...new Set(text.split('\n').map((w) => w.trim()).filter(Boolean))];
  const tooMany = words.length > MAX_WORDS;
  const tooLong = words.find((w) => w.length > 200);
  const ready = drafts.filter((d) => d.state === 'ready' && d.content && !contentProblem(d.content));

  async function save(list: Draft[]) {
    await library.addCards(deckId, list.map((d) => d.content!));
    removeDrafts(list.map((d) => d.id));
  }

  return (
    <Screen title="Add words" deckId={deckId} footer={ready.length > 1 ? (
      <Button label={`Save all ${ready.length} cards`} onPress={() => void save(ready)} />
    ) : undefined}>
      <Field label="Words or phrases" value={text} onChangeText={setText} multiline autoCapitalize="none" autoCorrect={false}
        hint="One per line, in Italian, English or German. Claude fills in the rest." />
      <Choice label="Language" options={LANGUAGES} value={language} onChange={setLanguage} />
      {tooMany && <T live color={c.wrong}>{`Look up at most ${MAX_WORDS} words at a time.`}</T>}
      {tooLong && <T live color={c.wrong}>Keep each word or phrase under 200 characters.</T>}
      {sync === 'offline' && <T muted>Claude needs a connection. You can still add words by hand.</T>}
      <Row>
        <Button grow label={words.length > 1 ? `Look up ${words.length} words` : 'Look up'} disabled={!words.length || tooMany || !!tooLong}
          onPress={() => { lookUp(deckId, words, language); setText(''); }} />
        <Button grow kind="soft" label="Add by hand" onPress={() => router.push({ pathname: '/card', params: { deck: deckId } })} />
      </Row>
      {drafts.length > 0 && (
        <>
          <Heading>Check before saving</Heading>
          <T small muted>{`${count(drafts.length, 'card')} not saved yet. Claude can make mistakes.`}</T>
          {drafts.map((draft) => <DraftCard key={draft.id} draft={draft} onSave={() => void save([draft])} />)}
        </>
      )}
    </Screen>
  );
}

function DraftCard({ draft, onSave }: { draft: Draft; onSave: () => void }) {
  const c = useColors();
  const { cards, decks } = useLibrary();
  const [editing, setEditing] = useState(false);
  const discard = <Button grow kind="plain" label="Discard" onPress={() => removeDrafts([draft.id])} />;

  if (draft.state === 'looking') {
    return <Panel><Row><ActivityIndicator color={c.accent} /><T live>{`Looking up "${draft.word}"`}</T></Row></Panel>;
  }
  if (draft.state === 'failed' || !draft.content) {
    return (
      <Panel>
        <T bold>{draft.word}</T>
        <T live color={c.wrong}>{draft.error ?? 'The lookup failed.'}</T>
        <Row>{discard}<Button grow kind="soft" label="Try again" onPress={() => lookUpAgain(draft.id)} /></Row>
      </Panel>
    );
  }

  const content = draft.content;
  const problem = contentProblem(content);
  const same = cards.find((card) => card.italian.toLowerCase() === content.italian.trim().toLowerCase());
  return (
    <Panel>
      {editing ? (
        <CardForm value={content} onChange={(next) => editDraft(draft.id, { content: next })} />
      ) : (
        <>
          <View style={{ gap: 2 }}>
            <T word style={{ fontSize: 26, lineHeight: 34 }}>{content.italian}</T>
            <T>{[content.english, content.german].filter(Boolean).join(' · ')}</T>
          </View>
          {content.example_it ? <View><T word style={{ fontStyle: 'italic' }}>{content.example_it}</T><T small muted>{content.example_en}</T></View> : null}
          {content.note ? <T small>{content.note}</T> : null}
          {content.conjugation && <ConjugationTable conjugation={content.conjugation} />}
          {draft.otherMeanings.length > 0 && (
            <View style={{ gap: 6 }}>
              <T small muted>Did you mean another meaning?</T>
              <Row style={{ flexWrap: 'wrap' }}>
                {draft.otherMeanings.map((m) => (
                  <Button key={m.english + m.german} kind="soft" label={[m.english, m.german].filter(Boolean).join(' · ')}
                    onPress={() => lookUpAgain(draft.id, m.english)} />
                ))}
              </Row>
            </View>
          )}
        </>
      )}
      {same && <T small color={c.close}>{`You already have "${same.italian}" in ${decks.find((d) => d.id === same.deck_id)?.name}.`}</T>}
      {problem && <T small live color={c.wrong}>{problem}</T>}
      <Row>
        {discard}
        <Button grow kind="soft" label={editing ? 'Done editing' : 'Edit'} onPress={() => setEditing(!editing)} />
        <Button grow label="Save" onPress={onSave} disabled={!!problem} />
      </Row>
    </Panel>
  );
}
