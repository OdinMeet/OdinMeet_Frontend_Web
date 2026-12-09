import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, RotateCw, Search } from 'lucide-react';
import { Avatar } from './Avatar';
import { detentAudio } from '../lib/audio';

export interface DialPerson {
  id: string;
  display_name: string;
  email?: string;
  avatar_url?: string | null;
  role_label?: string;
  online?: boolean;
}

interface SpatialDialProps {
  people: DialPerson[];
  activeId?: string | null;
  variant?: 'hero' | 'compact';
  onInspect?: (person: DialPerson, angleDeg: number) => void;
  onSelect: (person: DialPerson) => void;
  onOpenSearch?: () => void;
  onAngleChange?: (angleDeg: number) => void;
}

export const SpatialDial: React.FC<SpatialDialProps> = ({
  people,
  activeId,
  variant = 'hero',
  onInspect,
  onSelect,
  onOpenSearch,
  onAngleChange,
}) => {
  const isHero = variant === 'hero';
  const visibleCount = Math.min(people.length, isHero ? 8 : 7);
  const [rotationOffset, setRotationOffset] = useState(0); // continuous index offset
  const dragRef = useRef<{ active: boolean; startX: number; startOffset: number }>({
    active: false,
    startX: 0,
    startOffset: 0,
  });
  const lastStepRef = useRef(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const count = people.length;

  const triggerStep = useCallback(
    (nextOffset: number) => {
      setRotationOffset(nextOffset);
      const roundedStep = Math.round(nextOffset);
      const angleDeg = Math.round(((nextOffset * 24) % 360 + 360) % 360);
      onAngleChange?.(angleDeg);

      if (roundedStep !== lastStepRef.current) {
        lastStepRef.current = roundedStep;
        detentAudio.playDetentTick(1);
        if (count > 0) {
          const centerIdx = (((Math.floor(visibleCount / 2) + roundedStep) % count) + count) % count;
          const person = people[centerIdx];
          if (person) onInspect?.(person, angleDeg);
        }
      }
    },
    [count, onAngleChange, onInspect, people, visibleCount]
  );

  // Keyboard arrow support when dial is focused or globally on hero
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        triggerStep(rotationOffset - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        triggerStep(rotationOffset + 1);
      }
    };
    el.addEventListener('keydown', onKeyDown);
    return () => el.removeEventListener('keydown', onKeyDown);
  }, [rotationOffset, triggerStep]);

  const handleWheel = (e: React.WheelEvent) => {
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(delta) < 2) return;
    e.preventDefault();
    triggerStep(rotationOffset + delta * 0.012);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startOffset: rotationOffset,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    triggerStep(dragRef.current.startOffset - dx / 60);
  };

  const handlePointerUp = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    // Snap softly to nearest detent
    triggerStep(Math.round(rotationOffset));
  };

  // Arc geometry: U-shaped downward semi-circle
  const radiusX = isHero ? 215 : 138;
  const radiusY = isHero ? 155 : 96;
  const centerY = isHero ? 28 : 16;
  const containerHeight = isHero ? 236 : 148;
  const avatarSize = isHero ? 48 : 36;

  // Map visible slots along angles from ~166 deg (left) down to 90 deg (bottom) up to 14 deg (right)
  const slots = Array.from({ length: visibleCount }, (_, slotIdx) => {
    if (count === 0) return null;
    const frac = visibleCount === 1 ? 0.5 : slotIdx / (visibleCount - 1);
    const angleRad = Math.PI * (0.92 - frac * 0.84); // ~165.6° to ~14.4°
    const x = Math.cos(angleRad) * radiusX;
    const y = centerY + Math.sin(angleRad) * radiusY;

    const baseIdx = Math.round(rotationOffset);
    const personIdx = (((slotIdx + baseIdx) % count) + count) % count;
    const person = people[personIdx];
    const isCenter = slotIdx === Math.floor(visibleCount / 2);

    return { slotIdx, x, y, person, isCenter };
  }).filter(Boolean) as Array<{
    slotIdx: number;
    x: number;
    y: number;
    person: DialPerson;
    isCenter: boolean;
  }>;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      role="region"
      aria-label="Teammate spatial dial. Use left and right arrow keys or drag to rotate."
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        position: 'relative',
        width: '100%',
        maxWidth: isHero ? 640 : 460,
        height: containerHeight,
        margin: '0 auto',
        userSelect: 'none',
        touchAction: 'pan-y',
        cursor: 'grab',
        outline: 'none',
      }}
    >
      {/* Left Rotate Button */}
      <button
        type="button"
        className="icon-circle-btn"
        aria-label="Rotate dial left"
        onClick={() => triggerStep(Math.round(rotationOffset) - 1)}
        style={{
          position: 'absolute',
          left: isHero ? 16 : 8,
          top: isHero ? 24 : 10,
          zIndex: 4,
          width: isHero ? 36 : 32,
          height: isHero ? 36 : 32,
        }}
      >
        <RotateCcw size={isHero ? 16 : 14} />
      </button>

      {/* Central Search Button (Hero mode only) */}
      {isHero && onOpenSearch && (
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Open search command palette (Command K)"
          style={{
            position: 'absolute',
            left: '50%',
            top: 10,
            transform: 'translateX(-50%)',
            width: 52,
            height: 52,
            borderRadius: '9999px',
            border: 'none',
            background: '#065F2A',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            boxShadow: '0 8px 20px rgba(6, 95, 42, 0.28)',
            zIndex: 5,
            transition: 'transform 140ms ease, background-color 140ms ease',
          }}
        >
          <Search size={22} />
        </button>
      )}

      {/* Right Rotate Button */}
      <button
        type="button"
        className="icon-circle-btn"
        aria-label="Rotate dial right"
        onClick={() => triggerStep(Math.round(rotationOffset) + 1)}
        style={{
          position: 'absolute',
          right: isHero ? 16 : 8,
          top: isHero ? 24 : 10,
          zIndex: 4,
          width: isHero ? 36 : 32,
          height: isHero ? 36 : 32,
        }}
      >
        <RotateCw size={isHero ? 16 : 14} />
      </button>

      {/* Teammate Nodes along Semi-Circular Arc */}
      {slots.map(({ slotIdx, x, y, person }) => {
        const isActive = activeId ? person.id === activeId : false;
        return (
          <button
            key={`${slotIdx}-${person.id}`}
            type="button"
            onClick={() => onSelect(person)}
            onMouseEnter={() => {
              const angleDeg = Math.round(((rotationOffset * 24) % 360 + 360) % 360);
              onInspect?.(person, angleDeg);
            }}
            onFocus={() => {
              const angleDeg = Math.round(((rotationOffset * 24) % 360 + 360) % 360);
              onInspect?.(person, angleDeg);
            }}
            aria-label={`Chat with ${person.display_name}`}
            style={{
              position: 'absolute',
              left: `calc(50% + ${x}px)`,
              top: `${y}px`,
              transform: 'translate(-50%, -50%)',
              background: 'transparent',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              borderRadius: '9999px',
              transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
              zIndex: isActive ? 3 : 2,
            }}
          >
            <Avatar
              name={person.display_name}
              avatarUrl={person.avatar_url}
              size={avatarSize}
              activeRing={isActive}
            />
          </button>
        );
      })}
    </div>
  );
};
