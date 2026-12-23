import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { library, useLibrary } from '../data/app';
import { contentProblem } from '../lib/content';
import type { CardContent } from '../lib/types';
import { emptyContent } from '../lib/types';
import { CardForm } from '../ui/card-form';
import { Button, Choice, ConfirmButton, goBack, Screen, T } from '../ui/kit';
import { useColors } from '../ui/theme';

/** Edits a card (?id=) or adds one by hand (?deck=). */
export default function CardScreen() {
  const { id, deck: deckParam } = useLocalSearchParams<{ id?: string; deck?: string }>();
  const { decks, cards } = useLibrary();
  const card = cards.find((item) => item.id === id);
  if (id ? !card : !decks.some((d) => d.id === deckParam)) return <Redirect href="/" />;
  return <Editor key={id ?? 'new'} id={id} start={card ?? emptyContent()} startDeck={card?.deck_id ?? deckParam!} />;
}

function Editor({ id, start, startDeck }: { id?: string; start: CardContent; startDeck: string }) {
  const c = useColors();
  const { decks } = useLibrary();
  const [content, setContent] = useState(start);
  const [deckId, setDeckId] = useState(startDeck);
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    const found = contentProblem(content);
    if (found) return setProblem(found);
    if (id) await library.updateCard(id, content, deckId);
    else await library.addCards(deckId, [content]);
    goBack(deckId);
  }

  return (
    <Screen title={id ? 'Edit word' : 'New word'} deckId={startDeck} footer={(
      <>
        {problem && <T live color={c.wrong} style={{ marginBottom: 8 }}>{problem}</T>}
        <Button label="Save" onPress={() => void save()} />
      </>
    )}>
      <CardForm value={content} onChange={(next) => { setContent(next); setProblem(null); }} />
      {id && decks.length > 1 && (
        <Choice label="Deck" value={deckId} onChange={setDeckId} options={decks.map((d) => ({ value: d.id, label: d.name }))} />
      )}
      {id && (
        <ConfirmButton label="Delete word" question={`Delete "${start.italian}" on all your devices?`} confirm="Delete"
          onConfirm={() => { goBack(startDeck); void library.deleteCard(id); }} />
      )}
    </Screen>
  );
}
