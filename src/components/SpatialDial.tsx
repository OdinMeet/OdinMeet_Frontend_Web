import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, RotateCw } from 'lucide-react';
import { resolveAvatarUrl } from '../lib/api';
import { getPresenceMeta } from '../lib/presence';
import { Avatar, ProfileHoverTrigger, getAvatarColor, getInitials } from './Avatar';
import { detentAudio } from '../lib/audio';

export interface DialPerson {
  id: string;
  display_name: string;
  email?: string;
  avatar_url?: string | null;
  role_label?: string;
  online?: boolean;
  presence?: string;
}

interface SpatialDialProps {
  people: DialPerson[];
  activeId?: string | null;
  variant?: 'hero' | 'compact';
  searchOpen?: boolean;
  onInspect?: (person: DialPerson, angleDeg: number) => void;
  onSelect: (person: DialPerson) => void;
  onOpenSearch?: () => void;
  onAngleChange?: (angleDeg: number) => void;
}

export const SpatialDial: React.FC<SpatialDialProps> = ({
  people,
  activeId,
  variant = 'hero',
  searchOpen = false,
  onInspect,
  onSelect,
  onOpenSearch,
  onAngleChange,
}) => {
  const isHero = variant === 'hero';
  const count = people.length;
  const slotStep = count <= 1 ? 0 : count <= 7 ? 192 / count : 24;
  const period = Math.max(192, count * slotStep);

  const [phaseDeg, setPhaseDeg] = useState(14);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pulseKey, setPulseKey] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );

  const targetPhaseRef = useRef(14);
  const displayPhaseRef = useRef(14);
  const resumeAutoAtRef = useRef(0);
  const lastManualStepRef = useRef(0);
  const isWheelHoveredRef = useRef(false);
  const dragRef = useRef<{
    active: boolean;
    captured: boolean;
    pointerId: number;
    startX: number;
    startPhase: number;
  }>({
    active: false,
    captured: false,
    pointerId: -1,
    startX: 0,
    startPhase: 14,
  });
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Responsive semi-circle geometry for Desktop (>1180), Tablet (641-1180), Mobile (<=640)
  const heroGeo = useMemo(() => {
    if (viewportWidth > 1180) {
      return {
        shellWidth: 760,
        shellHeight: 360,
        domeWidth: 676,
        domeHeight: 338,
        innerWidth: 432,
        innerHeight: 216,
        radius: 278,
        avatarSize: 64,
        hubSize: 56,
        hubTop: 48,
        rimSize: 40,
        rimTop: 132,
        rimInset: 16,
      };
    }

    const domeWidth = Math.min(620, Math.max(280, viewportWidth - 20));
    const domeHeight = Math.round(domeWidth / 2);
    const innerWidth = Math.round(domeWidth * 0.64);
    const innerHeight = Math.round(innerWidth / 2);
    const radius = Math.round(domeWidth * 0.41);
    const avatarSize = viewportWidth <= 440 ? 44 : viewportWidth <= 720 ? 52 : 60;
    const hubSize = viewportWidth <= 640 ? 44 : 52;
    const hubTop = Math.round(domeHeight * 0.14);
    const rimSize = viewportWidth <= 640 ? 32 : 38;
    const rimTop = Math.round(domeHeight * 0.36);
    const rimInset = viewportWidth <= 640 ? 4 : 12;
    const shellWidth = Math.min(viewportWidth - 8, domeWidth + (viewportWidth <= 640 ? 8 : 56));
    const shellHeight = domeHeight + Math.round(avatarSize * 0.55) + 14;

    return {
      shellWidth,
      shellHeight,
      domeWidth,
      domeHeight,
      innerWidth,
      innerHeight,
      radius,
      avatarSize,
      hubSize,
      hubTop,
      rimSize,
      rimTop,
      rimInset,
    };
  }, [viewportWidth]);

  const fireManualDetent = useCallback(
    (nextPhase: number) => {
      const normalizedDeg = Math.round(((nextPhase % 360) + 360) % 360);
      onAngleChange?.(normalizedDeg);
      const stepIdx = slotStep > 0 ? Math.round(nextPhase / slotStep) : 0;
      if (stepIdx !== lastManualStepRef.current) {
        lastManualStepRef.current = stepIdx;
        detentAudio.playDetentTick(1);
        setPulseKey((k) => k + 1);
        if (count > 0) {
          const idx = (((-stepIdx % count) + count) % count);
          const p = people[idx];
          if (p) onInspect?.(p, normalizedDeg);
        }
      }
    },
    [count, onAngleChange, onInspect, people, slotStep]
  );

  const nudgeManual = useCallback(
    (deltaDeg: number) => {
      targetPhaseRef.current += deltaDeg;
      resumeAutoAtRef.current = performance.now() + 2400;
      fireManualDetent(targetPhaseRef.current);
    },
    [fireManualDetent]
  );

  // Continuous auto-rotation + smooth easing for manual steps (hero kinetic wheel)
  useEffect(() => {
    if (!isHero || count <= 1) return;
    let rafId = 0;
    let lastTs = performance.now();
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const isAutoActive =
        !reducedMotion &&
        !isWheelHoveredRef.current &&
        !dragRef.current.active &&
        !searchOpen &&
        now >= resumeAutoAtRef.current;

      if (isAutoActive) {
        targetPhaseRef.current += dt * 8.5;
        displayPhaseRef.current = targetPhaseRef.current;
        setPhaseDeg(displayPhaseRef.current);
      } else {
        const diff = targetPhaseRef.current - displayPhaseRef.current;
        if (Math.abs(diff) > 0.04) {
          displayPhaseRef.current += diff * Math.min(1, dt * 16);
          setPhaseDeg(displayPhaseRef.current);
        } else if (displayPhaseRef.current !== targetPhaseRef.current) {
          displayPhaseRef.current = targetPhaseRef.current;
          setPhaseDeg(displayPhaseRef.current);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [count, isHero, searchOpen]);

  // Keyboard arrow rotation when on hero view (and search panel is closed)
  useEffect(() => {
    if (!isHero) {
      const el = containerRef.current;
      if (!el) return;
      const onLocalKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          nudgeManual(-(slotStep || 24));
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          nudgeManual(slotStep || 24);
        }
      };
      el.addEventListener('keydown', onLocalKeyDown);
      return () => el.removeEventListener('keydown', onLocalKeyDown);
    }

    const onDocKeyDown = (e: KeyboardEvent) => {
      if (searchOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        nudgeManual(-(slotStep || 24));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nudgeManual(slotStep || 24);
      }
    };
    window.addEventListener('keydown', onDocKeyDown);
    return () => window.removeEventListener('keydown', onDocKeyDown);
  }, [isHero, nudgeManual, searchOpen, slotStep]);

  const handleWheel = (e: React.WheelEvent) => {
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(delta) < 2) return;
    e.preventDefault();
    nudgeManual(delta > 0 ? 15 : -15);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragRef.current = {
      active: true,
      captured: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startPhase: targetPhaseRef.current,
    };
    resumeAutoAtRef.current = performance.now() + 2600;
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    if (!dragRef.current.captured && Math.abs(dx) > 4) {
      dragRef.current.captured = true;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(dragRef.current.pointerId);
      } catch {
        // Ignore capture failure on synthetic pointers
      }
    }
    const nextPhase = dragRef.current.startPhase - dx * 0.3;
    targetPhaseRef.current = nextPhase;
    displayPhaseRef.current = nextPhase;
    resumeAutoAtRef.current = performance.now() + 2600;
    setPhaseDeg(nextPhase);
    fireManualDetent(nextPhase);
  };

  const handlePointerUp = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    dragRef.current.captured = false;
    resumeAutoAtRef.current = performance.now() + 2200;
  };

  const heroNodes = useMemo(() => {
    if (!isHero || count === 0) return [];
    if (count === 1) {
      return [
        {
          person: people[0],
          angleDeg: 90,
          x: 0,
          y: heroGeo.radius,
          opacity: 1,
        },
      ];
    }

    return people
      .map((person, idx) => {
        const rawDeg = (((idx * slotStep + phaseDeg) % period) + period) % period;
        if (rawDeg < 10 || rawDeg > 170) return null;
        const rad = (rawDeg * Math.PI) / 180;
        const x = heroGeo.radius * Math.cos(rad);
        const y = heroGeo.radius * Math.sin(rad);
        const edgeDist = Math.min(rawDeg - 10, 170 - rawDeg);
        const opacity = Math.max(0, Math.min(1, edgeDist / 14));
        return { person, angleDeg: rawDeg, x, y, opacity };
      })
      .filter(Boolean) as Array<{
      person: DialPerson;
      angleDeg: number;
      x: number;
      y: number;
      opacity: number;
    }>;
  }, [count, heroGeo.radius, isHero, people, period, phaseDeg, slotStep]);

  const hoveredHeroAngle = useMemo(() => {
    if (!hoveredId) return null;
    return heroNodes.find((n) => n.person.id === hoveredId)?.angleDeg ?? null;
  }, [heroNodes, hoveredId]);

  if (isHero) {
    const stepAdvance = slotStep || 24;
    return (
      <section
        ref={containerRef}
        aria-label="Teammate rotational wheel"
        className="km-wheel-shell"
        style={{
          width: `${heroGeo.shellWidth}px`,
          height: `${heroGeo.shellHeight}px`,
        }}
        onPointerEnter={(e) => {
          if (e.pointerType !== 'touch') {
            isWheelHoveredRef.current = true;
          }
        }}
        onPointerLeave={() => {
          isWheelHoveredRef.current = false;
          setHoveredId(null);
          resumeAutoAtRef.current = performance.now() + 900;
        }}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {/* Liquid Glass Semi-Circle Dock Backdrop with Inner Yellow Arc */}
        <div
          aria-hidden="true"
          className="km-wheel-dome"
          style={{
            width: `${heroGeo.domeWidth}px`,
            height: `${heroGeo.domeHeight}px`,
          }}
        >
          <div
            className="km-wheel-dome-inner"
            style={{
              width: `${heroGeo.innerWidth}px`,
              height: `${heroGeo.innerHeight}px`,
            }}
          />
          <div className="km-wheel-dome-sheen" />
        </div>

        {/* Orbiting Upright Teammate Avatars with Mac Dock Zoom on Hover */}
        <div className="km-wheel-rotor">
          {heroNodes.map(({ person, angleDeg, x, y, opacity }) => {
            const isHovered = hoveredId === person.id;
            const angDiff =
              hoveredHeroAngle !== null ? Math.abs(angleDeg - hoveredHeroAngle) : Infinity;

            let dockTransform = 'scale(1)';
            let zIndex = 20;
            if (isHovered) {
              dockTransform = 'scale(1.36) translateY(-4px)';
              zIndex = 36;
            } else if (angDiff <= stepAdvance * 1.15) {
              dockTransform = 'scale(1.14)';
              zIndex = 28;
            } else if (angDiff <= stepAdvance * 2.15) {
              dockTransform = 'scale(1.04)';
              zIndex = 23;
            }

            const resolvedSrc = resolveAvatarUrl(person.avatar_url);
            const presenceEmoji = getPresenceMeta(
              person.presence || (person.online ? 'free' : 'bye')
            ).emoji;

            return (
              <div
                key={person.id}
                className="km-wheel-avatar-slot"
                style={{
                  left: `${x}px`,
                  top: `${y}px`,
                  opacity,
                  zIndex,
                  pointerEvents: opacity < 0.18 ? 'none' : 'auto',
                }}
              >
                <ProfileHoverTrigger
                  name={person.display_name}
                  email={person.email}
                  avatarUrl={resolvedSrc}
                  status={person.presence || (person.online ? 'free' : 'bye')}
                >
                  <button
                    type="button"
                    aria-label={`Chat with ${person.display_name}`}
                    className="km-wheel-avatar-btn"
                    onPointerEnter={(e) => {
                      if (e.pointerType !== 'touch') {
                        setHoveredId(person.id);
                      }
                      const deg = Math.round(((phaseDeg % 360) + 360) % 360);
                      onInspect?.(person, deg);
                    }}
                    onFocus={() => {
                      setHoveredId(person.id);
                      const deg = Math.round(((phaseDeg % 360) + 360) % 360);
                      onInspect?.(person, deg);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      detentAudio.playDetentTick(1);
                      onSelect(person);
                    }}
                  >
                    <div
                      className="km-wheel-avatar-circle"
                      style={{
                        width: `${heroGeo.avatarSize}px`,
                        height: `${heroGeo.avatarSize}px`,
                        transform: dockTransform,
                        backgroundColor: resolvedSrc ? undefined : getAvatarColor(person.display_name).bg,
                        borderColor: isHovered || activeId === person.id ? 'var(--odin-yellow)' : undefined,
                      }}
                    >
                      {resolvedSrc ? (
                        <img src={resolvedSrc} alt={person.display_name} />
                      ) : (
                        <span
                          className="km-font-headline"
                          style={{
                            fontSize: `${heroGeo.avatarSize <= 48 ? 13 : 15}px`,
                            fontWeight: 600,
                            color: getAvatarColor(person.display_name).text,
                          }}
                        >
                          {getInitials(person.display_name)}
                        </span>
                      )}
                      <span className="km-wheel-emoji-badge" aria-hidden="true">
                        {presenceEmoji}
                      </span>
                    </div>
                  </button>
                </ProfileHoverTrigger>
              </div>
            );
          })}
        </div>

        {/* Central Yellow Search Hub */}
        {onOpenSearch && (
          <div className="km-search-hub-wrap" style={{ top: `${heroGeo.hubTop}px` }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span
                key={pulseKey}
                className={`km-hub-pulse-ring ${pulseKey > 0 ? 'active' : ''}`}
                aria-hidden="true"
              />
              <button
                type="button"
                aria-label="Open global search"
                aria-expanded={searchOpen}
                className="km-search-hub-btn"
                style={{
                  width: `${heroGeo.hubSize}px`,
                  height: `${heroGeo.hubSize}px`,
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  detentAudio.playDetentTick(1);
                  onOpenSearch();
                }}
              >
                <span
                  className="material-symbols-outlined"
                  style={{ fontSize: `${heroGeo.hubSize <= 44 ? 20 : 24}px` }}
                  aria-hidden="true"
                >
                  search
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Left & Right Rim Manual Rotation Controls */}
        <button
          type="button"
          aria-label="Rotate wheel counter-clockwise"
          className="km-rim-rotate-btn"
          style={{
            width: `${heroGeo.rimSize}px`,
            height: `${heroGeo.rimSize}px`,
            top: `${heroGeo.rimTop}px`,
            left: `${heroGeo.rimInset}px`,
          }}
          onClick={(e) => {
            e.stopPropagation();
            nudgeManual(-stepAdvance);
          }}
        >
          <span
            className="material-symbols-outlined"
            style={{ fontSize: `${heroGeo.rimSize <= 34 ? 17 : 20}px` }}
            aria-hidden="true"
          >
            rotate_left
          </span>
        </button>

        <button
          type="button"
          aria-label="Rotate wheel clockwise"
          className="km-rim-rotate-btn"
          style={{
            width: `${heroGeo.rimSize}px`,
            height: `${heroGeo.rimSize}px`,
            top: `${heroGeo.rimTop}px`,
            right: `${heroGeo.rimInset}px`,
          }}
          onClick={(e) => {
            e.stopPropagation();
            nudgeManual(stepAdvance);
          }}
        >
          <span
            className="material-symbols-outlined"
            style={{ fontSize: `${heroGeo.rimSize <= 34 ? 17 : 20}px` }}
            aria-hidden="true"
          >
            rotate_right
          </span>
        </button>
      </section>
    );
  }

  // Compact variant (preserved cleanly for ChatView across mobile, tablet, desktop)
  const visibleCount = Math.min(count, 7);
  const compactRadiusX = Math.min(138, Math.max(88, (viewportWidth - 64) * 0.34));
  const compactRadiusY = Math.round(compactRadiusX * 0.69);
  const centerY = 16;
  const compactAvatar = viewportWidth <= 440 ? 32 : 36;
  const baseIdx = Math.round(phaseDeg / 24);
  const compactSlots = Array.from({ length: visibleCount }, (_, sIdx) => {
    if (count === 0) return null;
    const frac = visibleCount === 1 ? 0.5 : sIdx / (visibleCount - 1);
    const angleRad = Math.PI * (0.92 - frac * 0.84);
    const x = Math.cos(angleRad) * compactRadiusX;
    const y = centerY + Math.sin(angleRad) * compactRadiusY;
    const personIdx = (((sIdx + baseIdx) % count) + count) % count;
    return { slotIdx: sIdx, x, y, person: people[personIdx] };
  }).filter(Boolean) as Array<{ slotIdx: number; x: number; y: number; person: DialPerson }>;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      role="region"
      aria-label="Compact teammate dial"
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        position: 'relative',
        width: '100%',
        maxWidth: 460,
        height: compactRadiusY + 46,
        margin: '0 auto',
        userSelect: 'none',
        touchAction: 'pan-y',
        cursor: 'grab',
        outline: 'none',
      }}
    >
      <button
        type="button"
        className="icon-circle-btn"
        aria-label="Rotate dial left"
        onClick={() => nudgeManual(-24)}
        style={{ position: 'absolute', left: 6, top: 10, zIndex: 4, width: 30, height: 30 }}
      >
        <RotateCcw size={14} />
      </button>
      <button
        type="button"
        className="icon-circle-btn"
        aria-label="Rotate dial right"
        onClick={() => nudgeManual(24)}
        style={{ position: 'absolute', right: 6, top: 10, zIndex: 4, width: 30, height: 30 }}
      >
        <RotateCw size={14} />
      </button>

      {compactSlots.map(({ slotIdx, x, y, person }) => {
        const isActive = activeId ? person.id === activeId : false;
        const isHovered = hoveredId === person.id;
        return (
          <button
            key={`${slotIdx}-${person.id}`}
            type="button"
            onClick={() => onSelect(person)}
            onPointerEnter={(e) => {
              if (e.pointerType !== 'touch') setHoveredId(person.id);
              onInspect?.(person, Math.round(phaseDeg));
            }}
            onPointerLeave={() => setHoveredId(null)}
            aria-label={`Chat with ${person.display_name}`}
            style={{
              position: 'absolute',
              left: `calc(50% + ${x}px)`,
              top: `${y}px`,
              transform: `translate(-50%, -50%) scale(${isHovered ? 1.25 : 1})`,
              background: 'transparent',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              borderRadius: '9999px',
              transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
              zIndex: isHovered ? 5 : isActive ? 3 : 2,
            }}
          >
            <Avatar
              name={person.display_name}
              avatarUrl={person.avatar_url}
              size={compactAvatar}
              activeRing={isActive || isHovered}
            />
          </button>
        );
      })}
    </div>
  );
};
