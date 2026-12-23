import { router } from 'expo-router';
import { useState } from 'react';
import { library, useLibrary, useStatus } from '../data/app';
import { count } from '../lib/format';
import { isDue } from '../lib/schedule';
import { LIMITS } from '../lib/types';
import { Button, Field, Heading, LinkRow, List, Panel, Row, Screen, T } from '../ui/kit';
import { SyncNote } from '../ui/sync-note';
import { useToday } from '../ui/use-today';

const BACKUP_DAYS = 30;

export default function Home() {
  const { decks, cards, cardsByDeck, schedules } = useLibrary();
  const { lastExport } = useStatus();
  const today = useToday();
  const [name, setName] = useState<string | null>(decks.length ? null : '');
  const dueIn = (list: typeof cards) => list.filter((card) => isDue(schedules.get(card.id)!, today)).length;
  const due = dueIn(cards);

  const oldest = cards.reduce((min, card) => (card.created_at < min ? card.created_at : min), new Date().toISOString());
  const backupDue = cards.length > 0 && Date.now() - Date.parse(lastExport ?? oldest) > BACKUP_DAYS * 86_400_000;

  async function addDeck() {
    if (!name?.trim()) return;
    const id = await library.addDeck(name);
    setName(null);
    router.push({ pathname: '/deck', params: { id } });
  }

  return (
    <Screen title="Vocab trainer" back={false} action={<Button kind="plain" label="Settings" onPress={() => router.push('/settings')} />}>
      <SyncNote />
      {cards.length > 0 && (
        <Panel tone="accent">
          <T word style={{ fontSize: 24, lineHeight: 32 }}>
            {due ? `${count(due, 'word')} to practise today` : 'Nothing left to practise today'}
          </T>
          {due > 0
            ? <Button label="Practise" onPress={() => router.push('/practice')} />
            : <Button label="Practise anyway" onPress={() => router.push('/practice')} />}
        </Panel>
      )}
      {backupDue && (
        <Panel tone="close">
          <T>{lastExport ? 'Your last export is more than a month old.' : "You haven't exported your words yet."} An export file is your only backup.</T>
          <Button kind="soft" label="Export now" onPress={() => router.push('/settings')} />
        </Panel>
      )}
      <Heading>Decks</Heading>
      {decks.length > 0 ? (
        <List>
          {decks.map((deck) => {
            const inside = cardsByDeck.get(deck.id) ?? [];
            const dueHere = dueIn(inside);
            return (
              <LinkRow key={deck.id} title={deck.name} detail={count(inside.length, 'word')} trailing={dueHere ? `${dueHere} due` : undefined}
                onPress={() => router.push({ pathname: '/deck', params: { id: deck.id } })} />
            );
          })}
        </List>
      ) : (
        <T muted>Create a deck to start adding words, for example "Everyday" or "Travel".</T>
      )}
      {name === null ? (
        <Button kind="soft" label="New deck" onPress={() => setName('')} />
      ) : (
        <Panel>
          <Field label="Deck name" value={name} onChangeText={setName} maxLength={LIMITS.deckName} onSubmitEditing={addDeck} autoFocus={decks.length > 0} />
          <Row>
            {decks.length > 0 && <Button grow kind="soft" label="Cancel" onPress={() => setName(null)} />}
            <Button grow label="Create deck" onPress={addDeck} disabled={!name.trim()} />
          </Row>
        </Panel>
      )}
    </Screen>
  );
}
