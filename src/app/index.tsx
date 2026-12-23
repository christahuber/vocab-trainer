import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { store, useLibrary, useStatus } from '../data/app';
import { count, dueText } from '../lib/format';
import { isDue } from '../lib/schedule';
import { SESSION_SIZE } from '../lib/session';
import type { Mode } from '../lib/types';
import { Button, Choice, Field, Heading, LinkRow, List, Panel, Screen, T } from '../ui/kit';
import { SyncNote } from '../ui/sync-note';
import { useToday } from '../ui/use-today';

const BACKUP_DAYS = 30;
/** Long lists are shown in steps, so the screen stays quick. */
const ROWS = 50;

const MODES = [
  { value: 'it-en', label: 'Italian → English/German' },
  { value: 'en-it', label: 'English/German → Italian' },
  { value: 'random', label: 'Random' },
] as const satisfies readonly { value: Mode; label: string }[];

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function Home() {
  const { cards, schedules } = useLibrary();
  const { lastExport } = useStatus();
  const today = useToday();
  const [mode, setMode] = useState<Mode>('it-en');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState(ROWS);
  useEffect(() => {
    void store.getMeta<{ mode: Mode }>('practice').then((saved) => { if (saved) setMode(saved.mode); }).catch(console.error);
  }, []);

  const due = cards.filter((card) => isDue(schedules.get(card.id)!, today)).length;
  const wanted = plain(search.trim());
  const found = wanted ? cards.filter((card) => plain(`${card.italian} ${card.english} ${card.german}`).includes(wanted)) : cards;

  const oldest = cards.reduce((min, card) => (card.created_at < min ? card.created_at : min), new Date().toISOString());
  const backupDue = cards.length > 0 && Date.now() - Date.parse(lastExport ?? oldest) > BACKUP_DAYS * 86_400_000;

  function choose(next: Mode) {
    setMode(next);
    void store.setMeta('practice', { mode: next }).catch(console.error);
  }

  return (
    <Screen title="Vocab trainer" back={false} action={<Button kind="plain" label="Settings" onPress={() => router.push('/settings')} />}>
      <SyncNote />
      {cards.length > 0 && (
        <Panel tone="accent">
          <T word style={{ fontSize: 24, lineHeight: 32 }}>
            {due ? `${count(due, 'word')} to practise today` : 'Nothing left to practise today'}
          </T>
          {due > SESSION_SIZE && <T small muted>{`You'll get ${SESSION_SIZE} at a time.`}</T>}
          {due === 0 && <T small muted>{"Extra practice won't push a word further away, but a mistake brings it back tomorrow."}</T>}
          <Choice label="Show me" options={MODES} value={mode} onChange={choose} />
          <Button label={due ? 'Practise' : 'Practise anyway'} onPress={() => router.push({ pathname: '/practice', params: { mode } })} />
        </Panel>
      )}
      {backupDue && (
        <Panel tone="close">
          <T>{lastExport ? 'Your last export is more than a month old.' : "You haven't exported your words yet."} An export file is your only backup.</T>
          <Button kind="soft" label="Export now" onPress={() => router.push('/settings')} />
        </Panel>
      )}
      <Button kind={cards.length ? 'soft' : 'main'} label="Add words" onPress={() => router.push('/add')} />
      <Heading>{cards.length ? `All words (${cards.length})` : 'All words'}</Heading>
      {cards.length === 0 && <T muted>No words here yet.</T>}
      {cards.length > 8 && (
        <Field label="Search" value={search} onChangeText={(text) => { setSearch(text); setRows(ROWS); }} autoCapitalize="none" autoCorrect={false} />
      )}
      {cards.length > 0 && found.length === 0 && <T muted>No words match your search.</T>}
      {found.length > 0 && (
        <List>
          {found.slice(0, rows).map((card) => (
            <LinkRow key={card.id} word title={card.italian} detail={[card.english, card.german].filter(Boolean).join(' · ')}
              trailing={dueText(schedules.get(card.id), today)} onPress={() => router.push({ pathname: '/card', params: { id: card.id } })} />
          ))}
        </List>
      )}
      {found.length > rows && <Button kind="soft" label={`Show more (${found.length - rows} left)`} onPress={() => setRows(rows + ROWS * 2)} />}
    </Screen>
  );
}
