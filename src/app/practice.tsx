import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Platform, View } from 'react-native';
import type { TextInput } from 'react-native';
import { library, useLibrary } from '../data/app';
import { checkAnswer } from '../lib/answer';
import type { Verdict } from '../lib/answer';
import { isDue } from '../lib/schedule';
import { advance, buildQueue } from '../lib/session';
import type { QueueItem } from '../lib/session';
import type { Card, Direction, Mode } from '../lib/types';
import { ConjugationTable } from '../ui/conjugation';
import { Button, Field, goBack, Panel, Row, Screen, T } from '../ui/kit';
import { MemoryAid } from '../ui/memory-aid';
import { useColors } from '../ui/theme';
import { useToday } from '../ui/use-today';

interface Session {
  queue: QueueItem[];
  total: number;
  /** Goes up with every answer, so each question starts fresh. */
  step: number;
  /** Cards whose first answer in this session was right, and wrong. */
  right: number;
  wrong: Card[];
}

const hasKeyboard = Platform.OS === 'web' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/** A second press this soon after checking is a slip, not "next". */
const SLIP_MS = 300;

export default function Practice() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode: Mode = params.mode === 'en-it' || params.mode === 'random' ? params.mode : 'it-en';
  const { cards, schedules } = useLibrary();
  const today = useToday();
  const due = cards.filter((card) => isDue(schedules.get(card.id)!, today));

  const newSession = (): Session => {
    const queue = buildQueue(due.length ? due : cards, schedules, mode);
    return { queue, total: queue.length, step: 0, right: 0, wrong: [] };
  };
  const [session, setSession] = useState(newSession);

  const answered = useCallback((card: Card, item: QueueItem, correct: boolean) => {
    void library.addReview(card.id, item.direction, correct).catch(console.error);
    setSession((s) => ({
      ...s,
      queue: advance(s.queue, correct, mode),
      step: s.step + 1,
      right: s.right + (correct && !item.repeat ? 1 : 0),
      wrong: !correct && !item.repeat ? [...s.wrong, card] : s.wrong,
    }));
  }, [mode]);

  if (!session.total) return <Redirect href="/" />;

  // A card can disappear mid-session if it's deleted on the other device.
  const queue = session.queue.filter((item) => cards.some((card) => card.id === item.cardId));
  const item = queue[0];
  if (!item) {
    return (
      <Screen title="Done">
        <Panel tone="accent">
          <T word style={{ fontSize: 24, lineHeight: 32 }}>{`${session.right} of ${session.total} right first time`}</T>
        </Panel>
        {session.wrong.length > 0 && (
          <Panel>
            <T bold>Coming back tomorrow</T>
            {session.wrong.map((card) => <T key={card.id}>{`${card.italian} · ${card.english}`}</T>)}
          </Panel>
        )}
        {due.length > 0 && <Button label={`Keep going (${due.length} left)`} onPress={() => setSession(newSession())} />}
        <Button kind={due.length ? 'soft' : 'main'} label="Finish" onPress={() => goBack()} />
      </Screen>
    );
  }
  const card = cards.find((entry) => entry.id === item.cardId)!;
  return <Question id={`${session.step} ${card.id}`} card={card} item={item} left={queue.length} onAnswer={answered} />;
}

interface Progress {
  id: string;
  typed: string;
  /** Asking, checked by the app, or shown so the person marks it. */
  phase: 'ask' | 'checked' | 'shown';
  verdict: Verdict | null;
  correct: boolean;
}

/**
 * One question. This component and its text box stay in place from one question
 * to the next, because an iPhone closes the keyboard when the box goes away.
 */
function Question({ id, card, item, left, onAnswer }: {
  id: string; card: Card; item: QueueItem; left: number; onAnswer: (card: Card, item: QueueItem, correct: boolean) => void;
}) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const fresh: Progress = { id, typed: '', phase: 'ask', verdict: null, correct: false };
  const [saved, setSaved] = useState(fresh);
  const { typed, phase, verdict, correct } = saved.id === id ? saved : fresh;
  const update = (change: Partial<Progress>) => setSaved((s) => ({ ...(s.id === id ? s : fresh), ...change }));
  const answeredId = useRef('');
  const checkedAt = useRef(0);

  // Leaving after the app has marked an answer still counts it.
  const leave = useRef(() => {});
  leave.current = () => { if (phase === 'checked' && answeredId.current !== id) onAnswer(card, item, correct); };
  useEffect(() => () => leave.current(), []);
  useEffect(() => { if (hasKeyboard) input.current?.focus(); }, [id]);

  function answer(result: boolean) {
    if (answeredId.current === id) return;
    answeredId.current = id;
    onAnswer(card, item, result);
  }
  function check() {
    const result = checkAnswer(typed, card, item.direction);
    checkedAt.current = Date.now();
    update({ phase: 'checked', verdict: result, correct: result.result !== 'wrong' });
  }
  function show() {
    input.current?.blur();
    update({ phase: 'shown' });
  }
  function next() {
    if (Date.now() - checkedAt.current >= SLIP_MS) answer(correct);
  }
  /** Go on the iPhone keyboard and Enter on a MacBook. */
  function submit() {
    if (phase === 'checked') next();
    else if (typed.trim()) check();
    else show();
  }
  /** Buttons take the focus, which would close the phone's keyboard. */
  const keepTyping = (action: () => void) => () => { action(); input.current?.focus(); };

  useKeys((key) => {
    if (phase === 'ask') {
      if (key === ' ' || key === 'Enter') submit();
    } else if (phase === 'checked') {
      if (key === 'Enter') next();
    } else if (key === '1') answer(false);
    else if (key === '2') answer(true);
  });

  const footer = phase === 'shown' ? (
    <Row><Button grow kind="wrong" label="Wrong" onPress={() => answer(false)} /><Button grow kind="right" label="Right" onPress={() => answer(true)} /></Row>
  ) : phase === 'checked' ? (
    <Row>
      <Button grow kind="soft" label={correct ? 'Count as wrong' : 'Count as right'} onPress={keepTyping(() => update({ correct: !correct }))} />
      <Button grow label="Next" onPress={keepTyping(() => answer(correct))} />
    </Row>
  ) : undefined;

  return (
    <Screen title={`${left} left`} page={id} footer={footer} action={<Button kind="plain" label="Edit" onPress={() => router.push({ pathname: '/card', params: { id: card.id } })} />}>
      <Panel style={{ paddingVertical: 28, alignItems: 'center' }}>
        <Face card={card} direction={item.direction} />
      </Panel>
      {phase !== 'shown' && (
        <Field ref={input} label={phase === 'checked' ? 'You typed' : item.direction === 'en-it' ? 'Type it in Italian' : 'Type it in English'}
          value={typed} onChangeText={(text) => { if (phase === 'ask') update({ typed: text }); }}
          onSubmitEditing={(event) => { if (!(event.nativeEvent as { repeat?: boolean }).repeat) submit(); }}
          blurOnSubmit={false} enterKeyHint="go" autoCapitalize="none" autoCorrect={false} spellCheck={false} autoComplete="off"
          lang={item.direction === 'en-it' ? 'it' : 'en'} />
      )}
      {phase === 'ask' && (
        <Row>
          <Button grow kind="soft" label="Show answer" onPress={show} />
          <Button grow label="Check" onPress={keepTyping(check)} disabled={!typed.trim()} />
        </Row>
      )}
      {phase === 'checked' && verdict && <VerdictNote verdict={verdict} correct={correct} />}
      {phase !== 'ask' && <Answer card={card} direction={item.direction} />}
      {hasKeyboard && phase === 'shown' && <T small muted>On a keyboard: 1 for wrong, 2 for right.</T>}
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
      <MemoryAid text={card.mnemonic} />
      {card.conjugation && <ConjugationTable conjugation={card.conjugation} />}
    </Panel>
  );
}

function VerdictNote({ verdict, correct }: { verdict: Verdict; correct: boolean }) {
  const c = useColors();
  const tone = !correct ? 'wrong' : verdict.result === 'close' ? 'close' : 'right';
  const overruled = correct !== (verdict.result !== 'wrong');
  const title = overruled ? (correct ? 'Counted as right' : 'Counted as wrong')
    : { right: 'Right', close: 'Right, but check the spelling', wrong: 'Not quite' }[verdict.result];
  return (
    <Panel tone={tone} style={{ gap: 4 }}>
      <T bold live color={c[tone]}>{title}</T>
      {verdict.result !== 'right' ? <T>{`The correct form is "${verdict.expected}".`}</T> : null}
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
