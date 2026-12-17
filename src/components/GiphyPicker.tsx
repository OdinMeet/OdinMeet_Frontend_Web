import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, Sparkles } from 'lucide-react';
import { gifsApi } from '../lib/api';
import type { GiphyItem } from '../types/api';

const PAGE_SIZE = 4;

const FALLBACK_GIPHY_GIFS: GiphyItem[] = [
  {
    id: 'fallback-1',
    title: 'Applause',
    preview_url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/200w.gif',
    gif_url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
  },
  {
    id: 'fallback-2',
    title: 'Thumbs Up',
    preview_url: 'https://media.giphy.com/media/111ebonMs90YLu/200w.gif',
    gif_url: 'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif',
  },
  {
    id: 'fallback-3',
    title: 'Celebrate',
    preview_url: 'https://media.giphy.com/media/g9582DNuQppxC/200w.gif',
    gif_url: 'https://media.giphy.com/media/g9582DNuQppxC/giphy.gif',
  },
  {
    id: 'fallback-4',
    title: 'Mind Blown',
    preview_url: 'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/200w.gif',
    gif_url: 'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/giphy.gif',
  },
  {
    id: 'fallback-5',
    title: 'Excited',
    preview_url: 'https://media.giphy.com/media/5GoVLqeAOo6PK/200w.gif',
    gif_url: 'https://media.giphy.com/media/5GoVLqeAOo6PK/giphy.gif',
  },
  {
    id: 'fallback-6',
    title: 'Thank You',
    preview_url: 'https://media.giphy.com/media/osjgQPWRx3cac/200w.gif',
    gif_url: 'https://media.giphy.com/media/osjgQPWRx3cac/giphy.gif',
  },
];

function parseDirectGiphyUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    if (host.includes('giphy.com')) {
      if (host.startsWith('media') || trimmed.toLowerCase().endsWith('.gif')) {
        return trimmed;
      }
      const segments = url.pathname.split('/').filter(Boolean);
      const last = segments[segments.length - 1] || '';
      const id = last.includes('-') ? last.split('-').pop() : last;
      if (id && /^[a-zA-Z0-9]+$/.test(id)) {
        return `https://media.giphy.com/media/${id}/giphy.gif`;
      }
    }
    if (/\.(gif|webp)(\?|$)/i.test(url.pathname)) {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

interface GiphyPickerProps {
  compact?: boolean;
  darkSurface?: boolean;
  onSelect: (gifUrl: string) => void;
}

export const GiphyPicker: React.FC<GiphyPickerProps> = ({
  compact = false,
  darkSurface = false,
  onSelect,
}) => {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<GiphyItem[]>([]);
  const [configured, setConfigured] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [page, setPage] = useState<number>(0);

  const pastedGifUrl = useMemo(() => parseDirectGiphyUrl(query), [query]);

  useEffect(() => {
    setPage(0);
  }, [query]);

  useEffect(() => {
    if (pastedGifUrl) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setErrMsg(null);
      gifsApi
        .search(query, 24)
        .then((res) => {
          if (cancelled) return;
          setConfigured(res.configured);
          setItems(res.items);
          setPage(0);
        })
        .catch(() => {
          if (!cancelled) {
            setErrMsg('Unable to search Giphy right now.');
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, pastedGifUrl]);

  const visibleItems = useMemo(() => {
    if (configured && items.length > 0) return items;
    if (!configured) {
      const q = query.trim().toLowerCase();
      return q
        ? FALLBACK_GIPHY_GIFS.filter((g) => g.title.toLowerCase().includes(q))
        : FALLBACK_GIPHY_GIFS;
    }
    return items;
  }, [configured, items, query]);

  const totalPages = Math.max(1, Math.ceil(visibleItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = useMemo(
    () => visibleItems.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE),
    [visibleItems, safePage]
  );
  const cardHeight = compact ? 92 : 124;

  return (
    <div
      style={{
        width: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: compact ? '10px 12px' : '12px 18px',
        borderTop: darkSurface
          ? '1px solid rgba(255,255,255,0.08)'
          : '1px solid var(--km-outline-variant)',
        background: darkSurface
          ? 'rgba(255,255,255,0.04)'
          : 'var(--km-surface-container-low)',
        flexShrink: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 10px',
            borderRadius: 9999,
            border: darkSurface
              ? '1px solid rgba(255,255,255,0.16)'
              : '1px solid var(--km-outline-variant)',
            background: darkSurface
              ? 'rgba(0,0,0,0.28)'
              : 'var(--km-surface-container-lowest)',
          }}
        >
          <Search
            size={13}
            style={{
              color: darkSurface ? '#EECB72' : 'var(--km-on-surface-variant)',
              flexShrink: 0,
            }}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Giphy GIFs or paste a Giphy link..."
            aria-label="Search Giphy GIFs"
            style={{
              width: '100%',
              border: 'none',
              background: 'transparent',
              outline: 'none',
              fontSize: 12,
              color: darkSurface ? '#F5F2EA' : 'var(--km-on-surface)',
            }}
          />
        </div>
        {totalPages > 1 && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={safePage === 0}
              aria-label="Previous GIFs"
              style={{
                width: 24,
                height: 24,
                borderRadius: 9999,
                border: darkSurface
                  ? '1px solid rgba(255,255,255,0.16)'
                  : '1px solid var(--km-outline-variant)',
                background: 'transparent',
                color: darkSurface ? '#F5F2EA' : 'var(--km-on-surface)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: safePage === 0 ? 'default' : 'pointer',
                opacity: safePage === 0 ? 0.35 : 1,
                padding: 0,
              }}
            >
              <ChevronLeft size={13} />
            </button>
            <span
              style={{
                fontSize: 10.5,
                minWidth: 28,
                textAlign: 'center',
                color: darkSurface ? '#D0C5B2' : 'var(--km-on-surface-variant)',
              }}
            >
              {safePage + 1}/{totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={safePage >= totalPages - 1}
              aria-label="Next GIFs"
              style={{
                width: 24,
                height: 24,
                borderRadius: 9999,
                border: darkSurface
                  ? '1px solid rgba(255,255,255,0.16)'
                  : '1px solid var(--km-outline-variant)',
                background: 'transparent',
                color: darkSurface ? '#F5F2EA' : 'var(--km-on-surface)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: safePage >= totalPages - 1 ? 'default' : 'pointer',
                opacity: safePage >= totalPages - 1 ? 0.35 : 1,
                padding: 0,
              }}
            >
              <ChevronRight size={13} />
            </button>
          </div>
        )}

        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: '0.02em',
            padding: '3px 7px',
            borderRadius: 9999,
            background: 'rgba(209, 176, 90, 0.2)',
            color: darkSurface ? '#EECB72' : '#755B09',
            flexShrink: 0,
          }}
        >
          <Sparkles size={10} /> GIPHY
        </span>
      </div>

      {pastedGifUrl && (
        <button
          type="button"
          onClick={() => onSelect(pastedGifUrl)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: 6,
            borderRadius: 10,
            border: '1px solid var(--odin-yellow)',
            background: darkSurface ? 'rgba(0,0,0,0.35)' : 'var(--km-surface-container-lowest)',
            color: darkSurface ? '#F5F2EA' : 'var(--km-on-surface)',
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <img
            src={pastedGifUrl}
            alt="Pasted GIF preview"
            style={{ width: 56, height: 44, objectFit: 'cover', borderRadius: 6 }}
          />
          <span style={{ fontSize: 12, fontWeight: 600 }}>Use pasted GIF link</span>
        </button>
      )}

      {!configured && !pastedGifUrl && (
        <div
          style={{
            fontSize: 11,
            color: darkSurface ? '#D0C5B2' : 'var(--km-on-surface-variant)',
          }}
        >
          Showing quick GIFs — paste any Giphy link above, or set <code>GIPHY_API_KEY</code> on the server to browse all of Giphy.
        </div>
      )}

      {errMsg && (
        <div style={{ fontSize: 11.5, color: '#FFB4AB' }}>{errMsg}</div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: compact
            ? 'repeat(2, minmax(0, 1fr))'
            : 'repeat(auto-fit, minmax(135px, 1fr))',
          gap: 10,
        }}
      >
        {loading ? (
          <div
            style={{
              gridColumn: '1 / -1',
              padding: '16px 8px',
              textAlign: 'center',
              fontSize: 12,
              color: darkSurface ? '#D0C5B2' : 'var(--km-on-surface-variant)',
            }}
          >
            Searching Giphy…
          </div>
        ) : pageItems.length === 0 ? (
          <div
            style={{
              gridColumn: '1 / -1',
              padding: '14px 8px',
              textAlign: 'center',
              fontSize: 12,
              color: darkSurface ? '#D0C5B2' : 'var(--km-on-surface-variant)',
            }}
          >
            No matching GIFs found.
          </div>
        ) : (
          pageItems.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => onSelect(g.gif_url)}
              title={g.title || 'Send GIF'}
              style={{
                display: 'block',
                width: '100%',
                height: cardHeight,
                minHeight: cardHeight,
                padding: 3,
                borderRadius: 10,
                border: darkSurface
                  ? '1px solid rgba(255,255,255,0.14)'
                  : '1px solid var(--km-outline-variant)',
                background: darkSurface ? 'rgba(0,0,0,0.3)' : 'var(--km-surface-container-lowest)',
                cursor: 'pointer',
                overflow: 'hidden',
                boxSizing: 'border-box',
              }}
            >
              <img
                src={g.preview_url}
                alt={g.title || 'Giphy GIF'}
                loading="lazy"
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  borderRadius: 7,
                  display: 'block',
                }}
              />
            </button>
          ))
        )}
      </div>
    </div>
  );
};
