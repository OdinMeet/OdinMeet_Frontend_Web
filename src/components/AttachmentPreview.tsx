import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileText, Film, Maximize2, X } from 'lucide-react';
import { attachmentsApi } from '../lib/api';
import type { Attachment } from '../types/api';

const inlineUrlCache = new Map<string, { url: string; expiresAt: number }>();

export function isImageAttachment(att: Pick<Attachment, 'content_type' | 'file_name'>): boolean {
  const ct = (att.content_type || '').toLowerCase();
  if (ct.startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|avif|bmp|heic|heif)(\?|$)/i.test(att.file_name || '');
}

export function isVideoAttachment(att: Pick<Attachment, 'content_type' | 'file_name'>): boolean {
  const ct = (att.content_type || '').toLowerCase();
  if (ct.startsWith('video/')) return true;
  return /\.(mp4|webm|mov|m4v|ogv|mkv)(\?|$)/i.test(att.file_name || '');
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface PreviewLightboxTarget {
  url: string;
  fileName: string;
  kind: 'image' | 'video';
  attachmentId: string;
}

interface AttachmentLightboxModalProps {
  target: PreviewLightboxTarget | null;
  onClose: () => void;
  onDownload: (attachmentId: string, fileName: string) => void;
}

export const AttachmentLightboxModal: React.FC<AttachmentLightboxModalProps> = ({
  target,
  onClose,
  onDownload,
}) => {
  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  if (!target || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${target.fileName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 140,
        backgroundColor: 'rgba(10, 12, 16, 0.88)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 18,
      }}
    >
      {/* Top bar */}
      <div
        style={{
          width: '100%',
          maxWidth: 960,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 12,
          color: '#F5F2EA',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            minWidth: 0,
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          {target.kind === 'video' ? (
            <Film size={16} style={{ color: '#D1B05A', flexShrink: 0 }} />
          ) : null}
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {target.fileName}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => onDownload(target.attachmentId, target.fileName)}
            className="pill-btn pill-btn-primary"
            style={{ padding: '6px 12px', fontSize: 12 }}
          >
            <Download size={13} />
            <span>Download</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            style={{
              width: 34,
              height: 34,
              borderRadius: 9999,
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.08)',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Media Stage */}
      <div
        style={{
          width: '100%',
          maxWidth: 960,
          maxHeight: 'calc(100dvh - 104px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 16,
          overflow: 'hidden',
          background: '#050608',
          border: '1px solid rgba(209, 176, 90, 0.3)',
          boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
        }}
      >
        {target.kind === 'image' ? (
          <img
            src={target.url}
            alt={target.fileName}
            style={{
              maxWidth: '100%',
              maxHeight: 'calc(100dvh - 108px)',
              objectFit: 'contain',
              display: 'block',
            }}
          />
        ) : (
          <video
            src={target.url}
            controls
            autoPlay
            playsInline
            style={{
              width: '100%',
              maxHeight: 'calc(100dvh - 108px)',
              display: 'block',
              background: '#000',
            }}
          />
        )}
      </div>
    </div>,
    document.body
  );
};

interface AttachmentItemViewProps {
  attachment: Attachment;
  darkSurface?: boolean;
  compact?: boolean;
  onPreview: (target: PreviewLightboxTarget) => void;
  onDownload: (attachmentId: string, fileName: string) => void;
}

export const AttachmentItemView: React.FC<AttachmentItemViewProps> = ({
  attachment,
  darkSurface = false,
  compact = false,
  onPreview,
  onDownload,
}) => {
  const isImage = isImageAttachment(attachment);
  const isVideo = isVideoAttachment(attachment);
  const isMedia = isImage || isVideo;

  const [mediaUrl, setMediaUrl] = useState<string | null>(() => {
    const cached = inlineUrlCache.get(attachment.id);
    if (cached && cached.expiresAt > Date.now() + 10_000) return cached.url;
    return null;
  });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isMedia || mediaUrl) return;
    let cancelled = false;
    attachmentsApi
      .downloadUrl(attachment.id, true)
      .then((res) => {
        if (cancelled) return;
        const ttlMs = Math.max(30, (res.expires_in_secs || 300) - 20) * 1000;
        inlineUrlCache.set(attachment.id, {
          url: res.download_url,
          expiresAt: Date.now() + ttlMs,
        });
        setMediaUrl(res.download_url);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [attachment.id, isMedia, mediaUrl]);

  if (isMedia && mediaUrl && !failed) {
    return (
      <div
        style={{
          marginTop: 6,
          borderRadius: 12,
          overflow: 'hidden',
          border: darkSurface
            ? '1px solid rgba(255, 255, 255, 0.16)'
            : '1px solid var(--km-outline-variant, #D0C5B2)',
          background: darkSurface ? 'rgba(0, 0, 0, 0.35)' : '#111317',
          maxWidth: compact ? 240 : 320,
        }}
      >
        {isImage ? (
          <button
            type="button"
            onClick={() =>
              onPreview({
                url: mediaUrl,
                fileName: attachment.file_name,
                kind: 'image',
                attachmentId: attachment.id,
              })
            }
            style={{
              display: 'block',
              width: '100%',
              padding: 0,
              border: 'none',
              background: '#0C0E10',
              cursor: 'zoom-in',
              position: 'relative',
            }}
            title="Click to preview image"
          >
            <img
              src={mediaUrl}
              alt={attachment.file_name}
              onError={() => setFailed(true)}
              style={{
                width: '100%',
                maxHeight: compact ? 170 : 240,
                objectFit: 'cover',
                display: 'block',
              }}
            />
          </button>
        ) : (
          <video
            src={mediaUrl}
            controls
            playsInline
            preload="metadata"
            onError={() => setFailed(true)}
            style={{
              width: '100%',
              maxHeight: compact ? 170 : 240,
              display: 'block',
              background: '#000',
            }}
          />
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '5px 8px',
            background: darkSurface ? 'rgba(18, 20, 24, 0.92)' : 'rgba(20, 23, 28, 0.9)',
            color: '#F5F2EA',
            fontSize: 11,
          }}
        >
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              minWidth: 0,
            }}
            title={attachment.file_name}
          >
            {attachment.file_name}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
            <button
              type="button"
              onClick={() =>
                onPreview({
                  url: mediaUrl,
                  fileName: attachment.file_name,
                  kind: isVideo ? 'video' : 'image',
                  attachmentId: attachment.id,
                })
              }
              title="Expand preview"
              aria-label="Expand preview"
              style={{
                border: 'none',
                background: 'rgba(255,255,255,0.1)',
                color: '#EECB72',
                borderRadius: 6,
                width: 22,
                height: 22,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <Maximize2 size={11} />
            </button>
            <button
              type="button"
              onClick={() => onDownload(attachment.id, attachment.file_name)}
              title="Download"
              aria-label="Download attachment"
              style={{
                border: 'none',
                background: 'rgba(255,255,255,0.1)',
                color: '#F5F2EA',
                borderRadius: 6,
                width: 22,
                height: 22,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <Download size={11} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const sizeLabel = formatBytes(attachment.size_bytes);
  return (
    <button
      type="button"
      onClick={() => onDownload(attachment.id, attachment.file_name)}
      className={darkSurface ? undefined : 'km-attachment-card'}
      style={
        darkSurface
          ? {
              marginTop: 6,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              width: '100%',
              padding: '6px 9px',
              borderRadius: 9,
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(0,0,0,0.28)',
              color: '#F5F2EA',
              fontSize: 11.5,
              cursor: 'pointer',
              textAlign: 'left',
            }
          : undefined
      }
    >
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          minWidth: 0,
        }}
      >
        <FileText size={13} style={{ flexShrink: 0, color: '#D1B05A' }} />
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {attachment.file_name}
        </span>
        {sizeLabel && (
          <span style={{ fontSize: 10.5, opacity: 0.72, flexShrink: 0 }}>
            ({sizeLabel})
          </span>
        )}
      </span>
      <span className={darkSurface ? undefined : 'km-attachment-open'} style={darkSurface ? { color: '#EECB72', fontSize: 11 } : undefined}>
        <Download size={12} />
      </span>
    </button>
  );
};
