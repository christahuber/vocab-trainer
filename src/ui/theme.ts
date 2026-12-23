import { Platform, useColorScheme } from 'react-native';

const light = {
  page: '#F6F2EA', surface: '#FFFDF8', sunken: '#EDE7DB', line: '#DDD5C5',
  text: '#26221B', muted: '#6A6253', accent: '#1F5F4A', onAccent: '#FFFFFF', accentSoft: '#DDEAE2',
  right: '#1F6B3E', rightSoft: '#DDEEDF', close: '#80560A', closeSoft: '#F6E8C6', wrong: '#A8321F', wrongSoft: '#F8DFD8',
};
const dark: typeof light = {
  page: '#171512', surface: '#211E1A', sunken: '#2C2823', line: '#3C372F',
  text: '#F1ECE1', muted: '#B0A794', accent: '#8CCBB0', onAccent: '#10241C', accentSoft: '#243A31',
  right: '#8FD3A3', rightSoft: '#20382A', close: '#E7BF6A', closeSoft: '#3B301A', wrong: '#F09A86', wrongSoft: '#43251F',
};
export type Colors = typeof light;
export const useColors = (): Colors => (useColorScheme() === 'dark' ? dark : light);

/** Words are set in a serif, so vocabulary stands apart from the controls. */
export const serif = Platform.select({ web: 'ui-serif, "New York", Georgia, "Times New Roman", serif', ios: 'Georgia', default: 'serif' });
export const sans = Platform.select({ web: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', default: undefined });
