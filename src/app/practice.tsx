import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Platform, View } from 'react-native';
import type { TextInput } from 'react-native';
import { library, store, useLibrary } from '../data/app';
import { checkAnswer } from '../lib/answer';
import type { Verdict } from '../lib/answer';
import { count } from '../lib/format';
import { isDue } from '../lib/schedule';
import { advance, buildQueue, SESSION_SIZE } from '../lib/session';
import type { QueueItem } from '../lib/session';
import type { Card, Direction, Mode } from '../lib/types';
import { ConjugationTable } from '../ui/conjugation';
import { Button, Choice, Field, goBack, Panel, Row, Screen, T } from '../ui/kit';
import { useColors } from '../ui/theme';
import { useToday } from '../ui/use-today';

type Method = 'flip' | 'type';
interface Preferences {
  mode: Mode;
  method: Method;
}
interface Session extends Preferences {
  queue: QueueItem[];
  total: number;
  /** Goes up with every answer, so each question starts fresh. */
  step: number;
  /** Cards whose first answer in this session was right, and wrong. */
  right: number;
  wrong: Card[];
}

const MODES = [
  { value: 'it-en', label: 'Italian → English/German' },
  { value: 'en-it', label: 'English/German → Italian' },
  { value: 'random', label: 'Random' },
] as const satisfies readonly { value: Mode; label: string }[];
const METHODS = [
  { value: 'flip', label: 'Flip and mark myself' },
  { value: 'type', label: 'Type the answer' },
] as const satisfies readonly { value: Method; label: string }[];

const hasKeyboard = Platform.OS === 'web' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export default function Practice() {
  const { deck: deckId } = useLocalSearchParams<{ deck?: string }>();
  const { decks, cards, cardsByDeck, schedules } = useLibrary();
  const today = useToday();
  const [preferences, setPreferences] = useState<Preferences>({ mode: 'it-en', method: 'flip' });
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => {
    void store.getMeta<Preferences>('practice').then((saved) => { if (saved) setPreferences(saved); }).catch(console.error);
  }, []);

  const pool = deckId ? cardsByDeck.get(deckId) ?? [] : cards;
  const due = pool.filter((card) => isDue(schedules.get(card.id)!, today));
  const deckName = decks.find((d) => d.id === deckId)?.name;

  function begin() {
    const queue = buildQueue(due.length ? due : pool, schedules, preferences.mode);
    setSession({ ...preferences, queue, total: queue.length, step: 0, right: 0, wrong: [] });
    void store.setMeta('practice', preferences).catch(console.error);
  }

  const answered = useCallback((card: Card, item: QueueItem, correct: boolean) => {
    void library.addReview(card.id, item.direction, correct).catch(console.error);
    setSession((s) => s && {
      ...s,
      queue: advance(s.queue, correct, s.mode),
      step: s.step + 1,
      right: s.right + (correct && !item.repeat ? 1 : 0),
      wrong: !correct && !item.repeat ? [...s.wrong, card] : s.wrong,
    });
  }, []);

  if (!session) {
    return (
      <Screen title={deckName ?? 'Practise'} deckId={deckId}>
        <T muted>
          {!pool.length ? 'There are no words to practise yet.'
            : due.length ? `${count(due.length, 'word')} due.${due.length > SESSION_SIZE ? ` You'll get ${SESSION_SIZE} at a time.` : ''}`
            : "Nothing is due. Extra practice won't push a word further away, but a mistake brings it back tomorrow."}
        </T>
        <Choice label="Show me" options={MODES} value={preferences.mode} onChange={(mode) => setPreferences({ ...preferences, mode })} />
        <Choice label="Answer by" options={METHODS} value={preferences.method} onChange={(method) => setPreferences({ ...preferences, method })} />
        <Button label="Start" onPress={begin} disabled={!pool.length} />
      </Screen>
    );
  }

  // A card can disappear mid-session if it's deleted on the other device.
  const queue = session.queue.filter((item) => cards.some((card) => card.id === item.cardId));
  const item = queue[0];
  if (!item) {
    return (
      <Screen title="Done" deckId={deckId}>
        <Panel tone="accent">
          <T word style={{ fontSize: 24, lineHeight: 32 }}>{`${session.right} of ${session.total} right first time`}</T>
        </Panel>
        {session.wrong.length > 0 && (
          <Panel>
            <T bold>Coming back tomorrow</T>
            {session.wrong.map((card) => <T key={card.id}>{`${card.italian} · ${card.english}`}</T>)}
          </Panel>
        )}
        {due.length > 0 && <Button label={`Keep going (${due.length} left)`} onPress={begin} />}
        <Button kind={due.length ? 'soft' : 'main'} label="Finish" onPress={() => goBack(deckId)} />
      </Screen>
    );
  }
  const card = cards.find((entry) => entry.id === item.cardId)!;
  return (
    <Question key={session.step} card={card} item={item} method={session.method}
      left={queue.length} onAnswer={answered} />
  );
}

function Question({ card, item, method, left, onAnswer }: {
  card: Card; item: QueueItem; method: Method; left: number; onAnswer: (card: Card, item: QueueItem, correct: boolean) => void;
}) {
  const c = useColors();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [typed, setTyped] = useState('');
  const [open, setOpen] = useState(false);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [correct, setCorrect] = useState(false);

  // Leaving after the app has marked an answer still counts it.
  const answeredAlready = useRef(false);
  const leave = useRef(() => {});
  leave.current = () => { if (verdict && !answeredAlready.current) onAnswer(card, item, correct); };
  useEffect(() => () => leave.current(), []);
  useEffect(() => { if (method === 'type') input.current?.focus(); }, [method]);

  function answer(result: boolean) {
    if (answeredAlready.current) return;
    answeredAlready.current = true;
    onAnswer(card, item, result);
  }
  function check() {
    const result = checkAnswer(typed, card, item.direction);
    setVerdict(result);
    setCorrect(result.result !== 'wrong');
    setOpen(true);
  }

  useKeys((key) => {
    if (!open) {
      if (method === 'flip' && (key === ' ' || key === 'Enter')) setOpen(true);
      return;
    }
    if (method === 'type') {
      if (key === 'Enter') answer(correct);
    } else if (key === '1') answer(false);
    else if (key === '2') answer(true);
  });

  const footer = !open
    ? method === 'flip' ? <Button label="Show answer" onPress={() => setOpen(true)} /> : undefined
    : method === 'flip'
      ? <Row><Button grow kind="wrong" label="Wrong" onPress={() => answer(false)} /><Button grow kind="right" label="Right" onPress={() => answer(true)} /></Row>
      : (
        <Row>
          <Button grow kind="soft" label={correct ? 'Count as wrong' : 'Count as right'} onPress={() => setCorrect(!correct)} />
          <Button grow label="Next" onPress={() => answer(correct)} />
        </Row>
      );

  return (
    <Screen title={`${left} left`} footer={footer} action={<Button kind="plain" label="Edit" onPress={() => router.push({ pathname: '/card', params: { id: card.id } })} />}>
      <Panel style={{ paddingVertical: 28, alignItems: 'center' }}>
        <Face card={card} direction={item.direction} />
      </Panel>
      {!open && method === 'type' && (
        <>
          <Field ref={input} label={item.direction === 'en-it' ? 'In Italian' : 'In English'} value={typed} onChangeText={setTyped}
            onSubmitEditing={check} submitBehavior="submit" autoCapitalize="none" autoCorrect={false} spellCheck={false} autoComplete="off"
            lang={item.direction === 'en-it' ? 'it' : 'en'} />
          <Button label={typed.trim() ? 'Check' : "I don't know"} onPress={check} />
        </>
      )}
      {open && (
        <>
          {verdict && <VerdictNote verdict={verdict} typed={typed} correct={correct} />}
          <Answer card={card} direction={item.direction} />
        </>
      )}
      {hasKeyboard && open && method === 'flip' && <T small muted>On a keyboard: 1 for wrong, 2 for right.</T>}
    </Screen>
  );

}

function Face({ card, direction }: { card: Card; direction: Direction }) {
  const big = { fontSize: 34, lineHeight: 44, textAlign: 'center' } as const;
  if (direction === 'it-en') return <T word style={big}>{card.italian}</T>;
  return (
    <>
      <T word style={big}>{card.english}</T>
      {card.german ? <T word muted style={{ fontSize: 24, lineHeight: 32, textAlign: 'center' }}>{card.german}</T> : null}
    </>
  );
}

function Answer({ card, direction }: { card: Card; direction: Direction }) {
  return (
    <Panel style={{ gap: 16 }}>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Face card={card} direction={direction === 'it-en' ? 'en-it' : 'it-en'} />
      </View>
      {card.example_it ? (
        <View style={{ gap: 2 }}>
          <T word style={{ fontSize: 18, lineHeight: 26, fontStyle: 'italic' }}>{card.example_it}</T>
          {card.example_en ? <T small muted>{card.example_en}</T> : null}
        </View>
      ) : null}
      {card.note ? <T small>{card.note}</T> : null}
      {card.conjugation && <ConjugationTable conjugation={card.conjugation} />}
    </Panel>
  );
}

function VerdictNote({ verdict, typed, correct }: { verdict: Verdict; typed: string; correct: boolean }) {
  const c = useColors();
  const tone = !correct ? 'wrong' : verdict.result === 'close' ? 'close' : 'right';
  const overruled = correct !== (verdict.result !== 'wrong');
  const title = overruled ? (correct ? 'Counted as right' : 'Counted as wrong')
    : { right: 'Right', close: 'Right, but check the spelling', wrong: 'Not quite' }[verdict.result];
  return (
    <Panel tone={tone} style={{ gap: 4 }}>
      <T bold live color={c[tone]}>{title}</T>
      {typed.trim() && verdict.result !== 'right' ? <T>{`You typed "${typed.trim()}". The full form is "${verdict.expected}".`}</T> : null}
      {verdict.result === 'wrong' && verdict.german && !correct ? <T small>That's the German. The app checks the English.</T> : null}
    </Panel>
  );
}

/** Keyboard shortcuts for the MacBook. Keys typed into fields or on buttons are left alone. */
function useKeys(onKey: (key: string) => void) {
  const latest = useRef(onKey);
  latest.current = onKey;
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'web') return;
    // The key press that opened this card must not also answer it.
    const since = performance.now();
    let handled = since;
    const listener = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.timeStamp <= handled) return;
      if (target?.closest('input, textarea, button, [role="button"], [role="radio"]')) return;
      handled = event.timeStamp;
      if (event.key === ' ') event.preventDefault();
      latest.current(event.key);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []));
}
