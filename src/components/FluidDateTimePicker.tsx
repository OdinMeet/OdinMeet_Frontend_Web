import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock } from 'lucide-react';

interface FluidDateTimePickerProps {
  label: string;
  value: string; // Local 'YYYY-MM-DDTHH:mm'
  onChange: (nextLocalIso: string) => void;
  minLocalIso?: string;
  helperText?: string;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
const MINUTE_STEPS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] as const;

export function formatToLocalInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export function addMinutesLocal(localIso: string, minutes: number): string {
  const parsed = localIso ? new Date(localIso) : new Date();
  const base = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  return formatToLocalInput(new Date(base.getTime() + minutes * 60000));
}

export const FluidDateTimePicker: React.FC<FluidDateTimePickerProps> = ({
  label,
  value,
  onChange,
  minLocalIso,
  helperText,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);

  const selectedDate = useMemo(() => {
    const parsed = value ? new Date(value) : new Date();
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }, [value]);

  const [cursorMonth, setCursorMonth] = useState<Date>(
    () => new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1)
  );

  useEffect(() => {
    setCursorMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
  }, [selectedDate.getFullYear(), selectedDate.getMonth()]);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDocDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onDocDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const minDate = useMemo(() => {
    if (!minLocalIso) return null;
    const d = new Date(minLocalIso);
    return Number.isNaN(d.getTime()) ? null : d;
  }, [minLocalIso]);

  const year = cursorMonth.getFullYear();
  const month = cursorMonth.getMonth();

  const calendarDays = useMemo(() => {
    const firstWeekday = new Date(year, month, 1).getDay();
    const start = new Date(year, month, 1 - firstWeekday);
    const cells: Array<{ date: Date; inMonth: boolean }> = [];
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      cells.push({ date: d, inMonth: d.getMonth() === month });
    }
    return cells;
  }, [year, month]);

  const hours24 = selectedDate.getHours();
  const minutes = selectedDate.getMinutes();
  const isPm = hours24 >= 12;
  const hour12 = hours24 % 12 === 0 ? 12 : hours24 % 12;

  const commitDate = (next: Date) => {
    if (minDate && next.getTime() < minDate.getTime()) {
      onChange(formatToLocalInput(minDate));
      return;
    }
    onChange(formatToLocalInput(next));
  };

  const selectCalendarDay = (dayDate: Date) => {
    const next = new Date(selectedDate);
    next.setFullYear(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate());
    commitDate(next);
  };

  const selectHour12 = (h12: number) => {
    const next = new Date(selectedDate);
    const next24 = (h12 % 12) + (isPm ? 12 : 0);
    next.setHours(next24);
    commitDate(next);
  };

  const selectAmPm = (pm: boolean) => {
    if (pm === isPm) return;
    const next = new Date(selectedDate);
    const next24 = (hour12 % 12) + (pm ? 12 : 0);
    next.setHours(next24);
    commitDate(next);
  };

  const selectMinute = (m: number) => {
    const next = new Date(selectedDate);
    next.setMinutes(Math.max(0, Math.min(59, m)));
    commitDate(next);
  };

  const nudgeMinutes = (delta: number) => {
    const next = new Date(selectedDate.getTime() + delta * 60000);
    commitDate(next);
  };

  const isSameCalendarDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  const today = new Date();
  const displayDate = selectedDate.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const displayTime = selectedDate.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div ref={rootRef} style={{ position: 'relative', display: 'grid', gap: 5, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span style={{ fontSize: 12.5, fontWeight: 600 }}>{label}</span>
        {helperText && (
          <span style={{ fontSize: 11, color: 'var(--km-on-surface-variant, #7E7666)' }}>
            {helperText}
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          padding: '9px 12px',
          borderRadius: 12,
          border: open
            ? '1.5px solid var(--odin-yellow, #D1B05A)'
            : '1px solid var(--km-outline-variant, #D0C5B2)',
          background: 'var(--km-surface-container-low, #F3F3F6)',
          color: 'var(--km-on-surface, #1A1C1E)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          cursor: 'pointer',
          fontSize: 13,
          fontWeight: 500,
          textAlign: 'left',
          transition: 'border-color 150ms ease, box-shadow 150ms ease',
          boxShadow: open ? '0 0 0 3px rgba(209, 176, 90, 0.18)' : 'none',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <Calendar size={14} style={{ color: 'var(--odin-yellow, #D1B05A)', flexShrink: 0 }} />
          <span style={{ whiteSpace: 'nowrap' }}>{displayDate}</span>
        </span>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '2px 8px',
            borderRadius: 9999,
            background: 'rgba(209, 176, 90, 0.2)',
            fontFamily: 'Fira Code, monospace',
            fontSize: 12,
            fontWeight: 600,
            flexShrink: 0,
          }}
        >
          <Clock size={12} style={{ color: 'var(--odin-yellow, #D1B05A)' }} />
          <span>{displayTime}</span>
        </span>
      </button>

      {open && (
        <div
          style={{
            borderRadius: 16,
            border: '1px solid var(--odin-yellow, #D1B05A)',
            background: 'var(--km-surface-container-lowest, #FFFFFF)',
            color: 'var(--km-on-surface, #1A1C1E)',
            boxShadow: '0 18px 42px -10px rgba(12, 24, 31, 0.26)',
            padding: 12,
            display: 'grid',
            gap: 12,
          }}
        >
          {/* Fluid Calendar Section */}
          <div style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <button
                type="button"
                onClick={() => setCursorMonth(new Date(year, month - 1, 1))}
                aria-label="Previous month"
                style={navBtnStyle}
              >
                <ChevronLeft size={14} />
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontFamily: 'Outfit, sans-serif', fontSize: 13.5, fontWeight: 600 }}>
                  {cursorMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCursorMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                    selectCalendarDay(now);
                  }}
                  style={{
                    border: '1px solid var(--km-outline-variant, #D0C5B2)',
                    background: 'transparent',
                    color: 'var(--km-on-surface, #1A1C1E)',
                    borderRadius: 9999,
                    padding: '2px 8px',
                    fontSize: 10.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Today
                </button>
              </div>
              <button
                type="button"
                onClick={() => setCursorMonth(new Date(year, month + 1, 1))}
                aria-label="Next month"
                style={navBtnStyle}
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                gap: 3,
                textAlign: 'center',
                fontSize: 10.5,
                fontWeight: 600,
                color: 'var(--km-on-surface-variant, #7E7666)',
              }}
            >
              {WEEKDAYS.map((w) => (
                <div key={w} style={{ padding: '2px 0' }}>
                  {w}
                </div>
              ))}
              {calendarDays.map((cell) => {
                const selected = isSameCalendarDay(cell.date, selectedDate);
                const isToday = isSameCalendarDay(cell.date, today);
                const disabled = Boolean(
                  minDate &&
                    new Date(
                      cell.date.getFullYear(),
                      cell.date.getMonth(),
                      cell.date.getDate(),
                      23,
                      59
                    ).getTime() < minDate.getTime()
                );

                return (
                  <button
                    key={cell.date.toISOString()}
                    type="button"
                    disabled={disabled}
                    onClick={() => selectCalendarDay(cell.date)}
                    style={{
                      height: 28,
                      borderRadius: 8,
                      border: selected
                        ? '1px solid var(--odin-yellow, #D1B05A)'
                        : isToday
                          ? '1px dashed var(--odin-yellow, #D1B05A)'
                          : '1px solid transparent',
                      background: selected
                        ? 'var(--odin-yellow, #D1B05A)'
                        : 'transparent',
                      color: selected
                        ? '#0C181F'
                        : 'var(--km-on-surface, #1A1C1E)',
                      opacity: disabled ? 0.3 : cell.inMonth ? 1 : 0.42,
                      fontSize: 12,
                      fontWeight: selected || isToday ? 700 : 500,
                      cursor: disabled ? 'not-allowed' : 'pointer',
                      padding: 0,
                    }}
                  >
                    {cell.date.getDate()}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fluid Interactive Clock Section */}
          <div
            style={{
              borderTop: '1px solid var(--km-outline-variant, #D0C5B2)',
              paddingTop: 10,
              display: 'grid',
              gap: 9,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Clock size={12} style={{ color: 'var(--odin-yellow, #D1B05A)' }} />
                Select Time
              </span>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  onClick={() => nudgeMinutes(-5)}
                  style={nudgeBtnStyle}
                  title="Earlier 5m"
                >
                  -5m
                </button>
                <button
                  type="button"
                  onClick={() => nudgeMinutes(5)}
                  style={nudgeBtnStyle}
                  title="Later 5m"
                >
                  +5m
                </button>
                <div
                  style={{
                    display: 'inline-flex',
                    borderRadius: 9999,
                    border: '1px solid var(--km-outline-variant, #D0C5B2)',
                    padding: 2,
                    marginLeft: 4,
                  }}
                >
                  {(['AM', 'PM'] as const).map((period) => {
                    const active = (period === 'PM') === isPm;
                    return (
                      <button
                        key={period}
                        type="button"
                        onClick={() => selectAmPm(period === 'PM')}
                        style={{
                          border: 'none',
                          borderRadius: 9999,
                          padding: '2px 8px',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                          background: active ? 'var(--odin-yellow, #D1B05A)' : 'transparent',
                          color: active ? '#0C181F' : 'var(--km-on-surface, #1A1C1E)',
                        }}
                      >
                        {period}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Hours 1-12 */}
            <div style={{ display: 'grid', gap: 4 }}>
              <span style={{ fontSize: 10.5, color: 'var(--km-on-surface-variant, #7E7666)' }}>
                Hour
              </span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 4 }}>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => {
                  const active = hour12 === h;
                  return (
                    <button
                      key={h}
                      type="button"
                      onClick={() => selectHour12(h)}
                      style={{
                        height: 27,
                        borderRadius: 8,
                        border: active
                          ? '1px solid var(--odin-yellow, #D1B05A)'
                          : '1px solid var(--km-outline-variant, #D0C5B2)',
                        background: active
                          ? 'var(--odin-yellow, #D1B05A)'
                          : 'var(--km-surface-container-low, #F3F3F6)',
                        color: active ? '#0C181F' : 'var(--km-on-surface, #1A1C1E)',
                        fontSize: 12,
                        fontWeight: active ? 700 : 500,
                        cursor: 'pointer',
                      }}
                    >
                      {h}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Minutes 00-55 + exact minute slider */}
            <div style={{ display: 'grid', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 10.5, color: 'var(--km-on-surface-variant, #7E7666)' }}>
                  Minute
                </span>
                <span style={{ fontFamily: 'Fira Code, monospace', fontSize: 11, fontWeight: 600 }}>
                  :{String(minutes).padStart(2, '0')}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 4 }}>
                {MINUTE_STEPS.map((m) => {
                  const active = minutes === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => selectMinute(m)}
                      style={{
                        height: 27,
                        borderRadius: 8,
                        border: active
                          ? '1px solid var(--odin-yellow, #D1B05A)'
                          : '1px solid var(--km-outline-variant, #D0C5B2)',
                        background: active
                          ? 'var(--odin-yellow, #D1B05A)'
                          : 'var(--km-surface-container-low, #F3F3F6)',
                        color: active ? '#0C181F' : 'var(--km-on-surface, #1A1C1E)',
                        fontSize: 11.5,
                        fontWeight: active ? 700 : 500,
                        cursor: 'pointer',
                      }}
                    >
                      :{String(m).padStart(2, '0')}
                    </button>
                  );
                })}
              </div>
              <input
                type="range"
                aria-label="Fine tune minutes"
                min={0}
                max={59}
                step={1}
                value={minutes}
                onChange={(e) => selectMinute(Number(e.target.value))}
                style={{ width: '100%', accentColor: '#D1B05A', cursor: 'pointer', marginTop: 2 }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <input
                type="time"
                aria-label={`${label} exact time`}
                value={`${String(hours24).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`}
                onChange={(e) => {
                  const [hh, mm] = e.target.value.split(':').map(Number);
                  if (Number.isFinite(hh) && Number.isFinite(mm)) {
                    const next = new Date(selectedDate);
                    next.setHours(hh, mm, 0, 0);
                    commitDate(next);
                  }
                }}
                style={{
                  borderRadius: 8,
                  border: '1px solid var(--km-outline-variant, #D0C5B2)',
                  background: 'var(--km-surface-container-low, #F3F3F6)',
                  color: 'var(--km-on-surface, #1A1C1E)',
                  padding: '4px 8px',
                  fontSize: 12,
                }}
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="pill-btn pill-btn-primary"
                style={{ padding: '4px 14px', fontSize: 12 }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const navBtnStyle: React.CSSProperties = {
  width: 26,
  height: 26,
  borderRadius: 9999,
  border: '1px solid var(--km-outline-variant, #D0C5B2)',
  background: 'transparent',
  color: 'var(--km-on-surface, #1A1C1E)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  padding: 0,
};

const nudgeBtnStyle: React.CSSProperties = {
  border: '1px solid var(--km-outline-variant, #D0C5B2)',
  background: 'var(--km-surface-container-low, #F3F3F6)',
  color: 'var(--km-on-surface, #1A1C1E)',
  borderRadius: 9999,
  padding: '2px 7px',
  fontSize: 10.5,
  fontWeight: 600,
  cursor: 'pointer',
};
