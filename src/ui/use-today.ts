import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { localDay } from '../lib/schedule';

/** Today's date, kept right when the app stays open past midnight. */
export function useToday(): string {
  const [today, setToday] = useState(() => localDay());
  useEffect(() => {
    const check = () => setToday(localDay());
    const timer = setInterval(check, 60_000);
    const subscription = AppState.addEventListener('change', check);
    return () => { clearInterval(timer); subscription.remove(); };
  }, []);
  return today;
}
