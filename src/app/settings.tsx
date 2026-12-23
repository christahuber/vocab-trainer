import { useState } from 'react';
import { library, markExported, signOut, syncNow, useLibrary, useStatus } from '../data/app';
import { openFile, saveFile } from '../data/files';
import { ago, count } from '../lib/format';
import { localDay } from '../lib/schedule';
import { planImport, toExport } from '../lib/transfer';
import type { ImportPlan } from '../lib/transfer';
import { Button, ConfirmButton, Heading, Panel, Row, Screen, T } from '../ui/kit';
import { SyncNote } from '../ui/sync-note';
import { useColors } from '../ui/theme';

export default function Settings() {
  const c = useColors();
  const status = useStatus();
  const { cards, unsynced } = useLibrary();
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);

  async function exportWords() {
    setMessage(null);
    try {
      const saved = await saveFile(`vocab-trainer-${localDay()}.json`, JSON.stringify(toExport(library.raw()), null, 1));
      if (saved) await markExported();
    } catch (error) {
      console.error(error);
      setMessage({ text: "The file couldn't be saved. Try again.", bad: true });
    }
  }
  async function chooseImport() {
    setMessage(null);
    setPlan(null);
    try {
      const text = await openFile();
      if (text !== null) setPlan(planImport(text, library.raw()));
    } catch (error) {
      setMessage({ text: (error as Error).message, bad: true });
    }
  }
  async function runImport(chosen: ImportPlan) {
    await library.importRows(chosen);
    setPlan(null);
    setMessage({ text: 'Import finished.' });
  }

  const n = plan?.counts;
  const nothing = plan && !plan.decks.length && !plan.cards.length && !plan.reviews.length;
  return (
    <Screen title="Settings">
      <Heading>Backup</Heading>
      <T muted>{`The export holds your decks, words and progress in one file. ${status.lastExport ? `Last export: ${ago(status.lastExport)}.` : 'Not exported on this device yet.'}`}</T>
      <Row>
        <Button grow label="Export" onPress={() => void exportWords()} disabled={!cards.length} />
        <Button grow kind="soft" label="Import" onPress={() => void chooseImport()} />
      </Row>
      {message && <T live color={message.bad ? c.wrong : c.right}>{message.text}</T>}
      {plan && n && (
        <Panel>
          <T bold>{nothing ? 'Everything in this file is already here.' : 'This import will'}</T>
          {n.newDecks > 0 && <T>{`add ${count(n.newDecks, 'deck')}`}</T>}
          {n.newCards > 0 && <T>{`add ${count(n.newCards, 'word')}`}</T>}
          {n.changedCards > 0 && <T>{`replace ${count(n.changedCards, 'word')} with a newer version`}</T>}
          {plan.decks.length > n.newDecks && <T>{`rename ${count(plan.decks.length - n.newDecks, 'deck')}`}</T>}
          {n.newReviews > 0 && <T>{`add ${count(n.newReviews, 'practice answer')}`}</T>}
          {n.skipped > 0 && <T color={c.close}>{`${count(n.skipped, 'entry', 'entries')} can't be read and will be skipped.`}</T>}
          <Row>
            <Button grow kind="soft" label={nothing ? 'Close' : 'Cancel'} onPress={() => setPlan(null)} />
            {!nothing && <Button grow label="Import" onPress={() => void runImport(plan)} />}
          </Row>
        </Panel>
      )}
      <Heading>Sync</Heading>
      <SyncNote />
      <Button kind="soft" label="Sync now" onPress={() => void syncNow()} busy={status.sync === 'syncing'} />
      <Heading>Account</Heading>
      <T muted>{status.email ? `Signed in as ${status.email}.` : ''}</T>
      <ConfirmButton label="Sign out" confirm="Sign out" onConfirm={() => void signOut()}
        question={unsynced
          ? `${count(unsynced, 'change')} on this device ${unsynced === 1 ? "hasn't" : "haven't"} synced yet and will be lost. Sign out anyway?`
          : 'Your words will be removed from this device. They come back when you sign in again.'} />
    </Screen>
  );
}
