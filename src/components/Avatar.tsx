import React from 'react';

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: number;
  online?: boolean;
  activeRing?: boolean;
  className?: string;
}

export const Avatar: React.FC<AvatarProps> = ({
  name,
  avatarUrl,
  size = 44,
  online = false,
  activeRing = false,
  className = '',
}) => {
  const fontSize = Math.max(11, Math.round(size * 0.34));
  return (
    <span
      className={`avatar-circle ${className}`}
      style={{
        width: size,
        height: size,
        fontSize,
        boxShadow: activeRing ? '0 0 0 2.5px #D1B05A, 0 4px 12px rgba(209, 176, 90, 0.32)' : '0 2px 8px rgba(17, 24, 20, 0.08)',
        borderColor: activeRing ? '#D1B05A' : undefined,
      }}
    >
      {avatarUrl ? (
        <img src={avatarUrl} alt={name} />
      ) : (
        <span aria-hidden="true">{getInitials(name)}</span>
      )}
      {online && (
        <span
          className="online-badge"
          style={{
            width: Math.max(8, Math.round(size * 0.24)),
            height: Math.max(8, Math.round(size * 0.24)),
          }}
          aria-label="Online"
        />
      )}
    </span>
  );
};
