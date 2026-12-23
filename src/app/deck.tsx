import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { library, useLibrary } from '../data/app';
import { count, dueText } from '../lib/format';
import { isDue } from '../lib/schedule';
import { LIMITS } from '../lib/types';
import { Button, ConfirmButton, Field, goBack, LinkRow, Panel, Row, Screen, T } from '../ui/kit';
import { useColors } from '../ui/theme';
import { useToday } from '../ui/use-today';

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function DeckScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { decks, cardsByDeck, schedules } = useLibrary();
  const c = useColors();
  const today = useToday();
  const [search, setSearch] = useState('');
  const [name, setName] = useState<string | null>(null);
  const deck = decks.find((d) => d.id === id);
  if (!deck) return <Redirect href="/" />;

  const cards = cardsByDeck.get(deck.id) ?? [];
  const wanted = plain(search.trim());
  const shown = wanted ? cards.filter((card) => plain(`${card.italian} ${card.english} ${card.german}`).includes(wanted)) : cards;
  const due = cards.filter((card) => isDue(schedules.get(card.id)!, today)).length;

  async function rename() {
    if (!name?.trim()) return;
    await library.renameDeck(deck!.id, name);
    setName(null);
  }

  return (
    <Screen title={deck.name} action={<Button kind="plain" label={name === null ? 'Edit' : 'Done'} onPress={() => setName(name === null ? deck.name : null)} />}>
      {name !== null && (
        <Panel>
          <Field label="Deck name" value={name} onChangeText={setName} maxLength={LIMITS.deckName} onSubmitEditing={rename} />
          <Button kind="soft" label="Save name" onPress={rename} disabled={!name.trim() || name.trim() === deck.name} />
          <ConfirmButton label="Delete deck" confirm="Delete"
            question={`Delete "${deck.name}" and its ${count(cards.length, 'word')} on all your devices?`}
            onConfirm={() => { goBack(); void library.deleteDeck(deck.id); }} />
        </Panel>
      )}
      <Row>
        <Button grow label="Add words" onPress={() => router.push({ pathname: '/add', params: { deck: deck.id } })} />
        {cards.length > 0 && (
          <Button grow kind="soft" label={due ? `Practise ${due}` : 'Practise anyway'}
            onPress={() => router.push({ pathname: '/practice', params: { deck: deck.id } })} />
        )}
      </Row>
      {cards.length > 8 && <Field label="Search" value={search} onChangeText={setSearch} autoCapitalize="none" autoCorrect={false} />}
      {cards.length === 0 && <T muted>No words here yet.</T>}
      {cards.length > 0 && shown.length === 0 && <T muted>No words match your search.</T>}
      {shown.length > 0 && (
        <View style={{ borderRadius: 16, borderWidth: 1, borderColor: c.line, overflow: 'hidden' }}>
          <FlatList data={shown} scrollEnabled={false} keyExtractor={(card) => card.id} initialNumToRender={30}
            ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.line }} />}
            renderItem={({ item }) => (
              <LinkRow word title={item.italian} detail={[item.english, item.german].filter(Boolean).join(' · ')}
                trailing={dueText(schedules.get(item.id), today)} onPress={() => router.push({ pathname: '/card', params: { id: item.id } })} />
            )} />
        </View>
      )}
    </Screen>
  );
}
