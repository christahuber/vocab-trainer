import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { library, useLibrary } from '../data/app';
import { contentProblem } from '../lib/content';
import type { CardContent } from '../lib/types';
import { emptyContent } from '../lib/types';
import { CardForm } from '../ui/card-form';
import { Button, ConfirmButton, goBack, Screen, T } from '../ui/kit';
import { useColors } from '../ui/theme';

/** Edits a card (?id=) or adds one by hand (no id). */
export default function CardScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { cards } = useLibrary();
  const card = cards.find((item) => item.id === id);
  if (id && !card) return <Redirect href="/" />;
  return <Editor key={id ?? 'new'} id={id} start={card ?? emptyContent()} />;
}

function Editor({ id, start }: { id?: string; start: CardContent }) {
  const c = useColors();
  const [content, setContent] = useState(start);
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    const found = contentProblem(content);
    if (found) return setProblem(found);
    if (id) await library.updateCard(id, content);
    else await library.addCards([content]);
    goBack();
  }

  return (
    <Screen title={id ? 'Edit word' : 'New word'} footer={(
      <>
        {problem && <T live color={c.wrong} style={{ marginBottom: 8 }}>{problem}</T>}
        <Button label="Save" onPress={() => void save()} />
      </>
    )}>
      <CardForm value={content} onChange={(next) => { setContent(next); setProblem(null); }} />
      {id && (
        <ConfirmButton label="Delete word" question={`Delete "${start.italian}" on all your devices?`} confirm="Delete"
          onConfirm={() => { goBack(); void library.deleteCard(id); }} />
      )}
    </Screen>
  );
}
