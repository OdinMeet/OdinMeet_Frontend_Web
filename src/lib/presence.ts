export type CanonicalPresenceKey = 'free' | 'grinding' | 'not_available' | 'bye';

export interface PresenceOption {
  key: CanonicalPresenceKey;
  label: string;
  emoji: string;
  color: string;
}

export const PRESENCE_OPTIONS: readonly PresenceOption[] = [
  { key: 'free', label: 'Free', emoji: '😃', color: '#15803D' },
  { key: 'grinding', label: 'Grinding a lot', emoji: '🥱', color: '#B45309' },
  { key: 'not_available', label: 'Not available for you', emoji: '🤫', color: '#BA1A1A' },
  { key: 'bye', label: 'Bye', emoji: '🙋‍♂️', color: '#6B7280' },
] as const;

export function normalizePresenceKey(raw?: string | null): CanonicalPresenceKey {
  const s = (raw || '').trim().toLowerCase();
  if (s === 'free' || s === 'online' || s === 'active') return 'free';
  if (s === 'grinding' || s === 'grinding_a_lot' || s === 'away') return 'grinding';
  if (
    s === 'not_available' ||
    s === 'not_available_for_you' ||
    s === 'busy' ||
    s === 'dnd'
  ) {
    return 'not_available';
  }
  return 'bye';
}

export function getPresenceMeta(raw?: string | null): PresenceOption {
  const key = normalizePresenceKey(raw);
  return PRESENCE_OPTIONS.find((o) => o.key === key) || PRESENCE_OPTIONS[3];
}

export function formatPresenceStatus(raw?: string | null): string {
  const meta = getPresenceMeta(raw);
  return `${meta.emoji} ${meta.label}`;
}
