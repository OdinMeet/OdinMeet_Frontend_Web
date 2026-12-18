export type ParsedAppRoute =
  | { kind: 'home' }
  | { kind: 'login' }
  | { kind: 'register' }
  | { kind: 'guest' }
  | { kind: 'join'; code?: string }
  | { kind: 'verify-email' }
  | { kind: 'reset-password' }
  | { kind: 'oauth-callback' }
  | { kind: 'calendar-callback' }
  | { kind: 'chats'; conversationId?: string }
  | { kind: 'meetings'; meetingId?: string; prejoin?: boolean }
  | { kind: 'calendar' };

export function parsePathname(pathname: string, search = ''): ParsedAppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);

  if (clean === '/login') return { kind: 'login' };
  if (clean === '/register') return { kind: 'register' };
  if (clean === '/guest') return { kind: 'guest' };
  if (clean === '/verify-email') return { kind: 'verify-email' };
  if (clean === '/reset-password') return { kind: 'reset-password' };
  if (clean === '/oauth/callback') return { kind: 'oauth-callback' };
  if (clean === '/calendar/callback') return { kind: 'calendar-callback' };

  if (clean === '/join') {
    const qCode = params.get('join')?.trim();
    return { kind: 'join', code: qCode || undefined };
  }
  if (clean.startsWith('/join/')) {
    const rawCode = clean.slice('/join/'.length).split('/')[0];
    return { kind: 'join', code: rawCode ? decodeURIComponent(rawCode) : undefined };
  }

  if (clean === '/chats') return { kind: 'chats' };
  if (clean.startsWith('/chats/')) {
    const rawId = clean.slice('/chats/'.length).split('/')[0];
    return { kind: 'chats', conversationId: rawId ? decodeURIComponent(rawId) : undefined };
  }

  if (clean === '/calendar') return { kind: 'calendar' };

  if (clean === '/meetings') return { kind: 'meetings' };
  if (clean.startsWith('/meetings/')) {
    const rest = clean.slice('/meetings/'.length).split('/').filter(Boolean);
    const meetingId = rest[0] ? decodeURIComponent(rest[0]) : undefined;
    const prejoin = rest[1] === 'prejoin';
    return { kind: 'meetings', meetingId, prejoin };
  }

  const joinParam = params.get('join')?.trim();
  if (joinParam) {
    return { kind: 'join', code: joinParam };
  }

  return { kind: 'home' };
}

export function isAuthRouteKind(kind: ParsedAppRoute['kind']): boolean {
  return (
    kind === 'login' ||
    kind === 'register' ||
    kind === 'guest' ||
    kind === 'join' ||
    kind === 'verify-email' ||
    kind === 'reset-password' ||
    kind === 'oauth-callback'
  );
}

export function navigatePath(path: string, replace = false): void {
  if (typeof window === 'undefined') return;
  const current = window.location.pathname;
  if (current === path && !window.location.search) return;
  if (replace) {
    window.history.replaceState({}, '', path);
  } else {
    window.history.pushState({}, '', path);
  }
}
