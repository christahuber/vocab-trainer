import { useLibrary } from '../data/app';
import { addAids, costOf, stopAids, useAidsRun, withoutAid } from '../data/memory-aids';
import { count } from '../lib/format';
import { Button, Heading, Panel, Row, T } from './kit';
import { useColors } from './theme';

const TRIAL = 10;
const dollars = (amount: number) => (amount < 0.01 ? 'less than $0.01' : `about $${amount.toFixed(2)}`);

/** Offers memory aids for words saved without one. Nothing is spent until a button is pressed. */
export function MemoryAidsPanel() {
  const c = useColors();
  const { cards } = useLibrary();
  const run = useAidsRun();
  const left = withoutAid(cards);
  if (!run && !left.length) return null;
  return (
    <>
      <Heading>Memory aids</Heading>
      <Panel>
        {run?.running ? (
          <>
            <T live>{`${run.done} of ${count(run.total, 'word')} done. Keep the app open.`}</T>
            <Button kind="soft" label="Stop" onPress={stopAids} />
          </>
        ) : (
          <>
            {run && run.done > 0 && (
              <T live>{`Claude found a memory aid for ${run.found} of ${count(run.done, 'word')}. This used ${dollars(run.cost)} of your Claude credit.`}</T>
            )}
            {run?.error && <T live color={c.wrong}>{run.error}</T>}
            {left.length > 0 && (
              <>
                <T>{`${count(left.length, 'word')} ${left.length === 1 ? "hasn't" : "haven't"} been checked for a memory aid yet. Claude can do it for ${dollars(costOf(left.length, run))} of your credit. Your progress stays as it is.`}</T>
                <Row>
                  {left.length > TRIAL && <Button grow kind="soft" label={`Try ${TRIAL} first`} onPress={() => void addAids(left.slice(0, TRIAL))} />}
                  <Button grow label={left.length > TRIAL ? `Add to all ${left.length}` : 'Add memory aids'} onPress={() => void addAids(left)} />
                </Row>
              </>
            )}
          </>
        )}
      </Panel>
    </>
  );
}
