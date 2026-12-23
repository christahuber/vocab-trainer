import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/**
 * How much of the page the on-screen keyboard covers. An iPhone browser lays
 * the keyboard over the page without making the page shorter.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const view = Platform.OS === 'web' ? window.visualViewport : null;
    if (!view) return;
    const measure = () => {
      // Pinch zoom also makes the visible part smaller, but isn't a keyboard.
      const covered = view.scale > 1.01 ? 0 : Math.round(window.innerHeight - view.height);
      const next = covered > 100 ? covered : 0;
      setHeight(next);
      // The page itself never scrolls, so undo the browser's own shift.
      if (next) window.scrollTo(0, 0);
    };
    measure();
    view.addEventListener('resize', measure);
    return () => view.removeEventListener('resize', measure);
  }, []);
  return height;
}
