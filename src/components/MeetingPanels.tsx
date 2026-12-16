import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart2,
  Captions,
  Download,
  Film,
  Grid,
  Lock,
  Megaphone,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  ApiError,
  aiApi,
  breakoutsApi,
  pollsApi,
  recordingsApi,
} from '../lib/api';
import type {
  BreakoutAssignment,
  BreakoutRoom,
  MeetingParticipant,
  MeetingPoll,
  MeetingSummary,
  RecordingRecord,
  TranscriptSegment,
} from '../types/api';

interface PollsPanelProps {
  meetingId: string;
  isHostOrMod: boolean;
  refreshSignal: number;
  onError: (msg: string) => void;
}

export const PollsPanel: React.FC<PollsPanelProps> = ({
  meetingId,
  isHostOrMod,
  refreshSignal,
  onError,
}) => {
  const [polls, setPolls] = useState<MeetingPoll[]>([]);
  const [question, setQuestion] = useState('');
  const [optionsText, setOptionsText] = useState('Yes\nNo');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await pollsApi.list(meetingId);
      setPolls(list);
    } catch {
      // Ignore if guest without token
    }
  }, [meetingId]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const opts = optionsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!question.trim() || opts.length < 2) {
      onError('Enter a poll question and at least 2 options (one per line).');
      return;
    }
    setCreating(true);
    try {
      await pollsApi.create(meetingId, question.trim(), opts);
      setQuestion('');
      setOptionsText('Yes\nNo');
      await load();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Failed to create poll.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div style={panelWrapStyle}>
      <form onSubmit={handleCreate} style={darkCardStyle}>
        <div style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
          <BarChart2 size={14} style={{ color: 'var(--speaker-ring)' }} /> Create Poll
        </div>
        <input
          type="text"
          required
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Question…"
          style={darkInputStyle}
        />
        <textarea
          rows={3}
          value={optionsText}
          onChange={(e) => setOptionsText(e.target.value)}
          placeholder="One option per line"
          style={{ ...darkInputStyle, resize: 'vertical' }}
        />
        <button type="submit" disabled={creating} className="pill-btn pill-btn-primary" style={{ justifyContent: 'center', fontSize: 12 }}>
          <Plus size={13} /> Launch Poll
        </button>
      </form>

      {polls.length === 0 ? (
        <div style={emptyDarkStyle}>No polls yet.</div>
      ) : (
        polls.map((poll) => {
          const totalVotes = poll.options.reduce((sum, o) => sum + o.votes, 0);
          return (
            <div key={poll.id} style={darkCardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{poll.question}</div>
                {poll.is_closed && (
                  <span style={{ fontSize: 10.5, padding: '2px 7px', borderRadius: 9999, background: 'rgba(255,255,255,0.12)' }}>
                    Closed
                  </span>
                )}
              </div>
              <div style={{ display: 'grid', gap: 6 }}>
                {poll.options.map((opt) => {
                  const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
                  const chosen = poll.my_vote === opt.index;
                  return (
                    <button
                      key={opt.index}
                      type="button"
                      disabled={poll.is_closed}
                      onClick={() =>
                        void pollsApi
                          .vote(meetingId, poll.id, opt.index)
                          .then(() => load())
                          .catch((err) => onError(err instanceof ApiError ? err.message : 'Vote failed.'))
                      }
                      style={{
                        textAlign: 'left',
                        padding: '7px 10px',
                        borderRadius: 9,
                        border: chosen ? '1px solid var(--speaker-ring)' : '1px solid rgba(255,255,255,0.12)',
                        background: chosen ? 'rgba(74, 222, 128, 0.16)' : 'rgba(255,255,255,0.05)',
                        color: '#ffffff',
                        cursor: poll.is_closed ? 'default' : 'pointer',
                        fontSize: 12,
                        display: 'flex',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span>{opt.text}</span>
                      <span>
                        {opt.votes} ({pct}%)
                      </span>
                    </button>
                  );
                })}
              </div>
              {isHostOrMod && !poll.is_closed && (
                <button
                  type="button"
                  className="pill-btn"
                  style={{ ...darkGhostBtnStyle, fontSize: 11.5 }}
                  onClick={() =>
                    void pollsApi
                      .close(meetingId, poll.id)
                      .then(() => load())
                      .catch((err) => onError(err instanceof ApiError ? err.message : 'Close failed.'))
                  }
                >
                  Close Poll
                </button>
              )}
            </div>
          );
        })
      )}
    </div>
  );
};

interface BreakoutsPanelProps {
  meetingId: string;
  isHostOrMod: boolean;
  activeBreakoutId: string | null;
  participants: MeetingParticipant[];
  refreshSignal: number;
  onJoinBreakout: (room: BreakoutRoom) => Promise<void>;
  onReturnMain: () => Promise<void>;
  onError: (msg: string) => void;
  onInfo: (msg: string) => void;
}

export const BreakoutsPanel: React.FC<BreakoutsPanelProps> = ({
  meetingId,
  isHostOrMod,
  activeBreakoutId,
  participants,
  refreshSignal,
  onJoinBreakout,
  onReturnMain,
  onError,
  onInfo,
}) => {
  const [rooms, setRooms] = useState<BreakoutRoom[]>([]);
  const [assignments, setAssignments] = useState<Record<string, BreakoutAssignment[]>>({});
  const [roomName, setRoomName] = useState('');
  const [enforce, setEnforce] = useState(false);
  const [broadcastDraft, setBroadcastDraft] = useState('');
  const [assignTargetUser, setAssignTargetUser] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const list = await breakoutsApi.list(meetingId);
      setRooms(list);
      const map: Record<string, BreakoutAssignment[]> = {};
      await Promise.all(
        list.map(async (r) => {
          map[r.id] = await breakoutsApi.assignments(meetingId, r.id).catch(() => []);
        })
      );
      setAssignments(map);
    } catch {
      // Ignore
    }
  }, [meetingId]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomName.trim()) return;
    try {
      await breakoutsApi.create(meetingId, roomName.trim(), enforce);
      setRoomName('');
      await load();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Failed creating breakout room.');
    }
  };

  return (
    <div style={panelWrapStyle}>
      {activeBreakoutId && (
        <button
          type="button"
          className="pill-btn pill-btn-primary"
          style={{ justifyContent: 'center' }}
          onClick={() => void onReturnMain()}
        >
          <RotateCcw size={13} /> Return to Main Room
        </button>
      )}

      {isHostOrMod && (
        <>
          <form onSubmit={handleCreate} style={darkCardStyle}>
            <div style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Grid size={14} style={{ color: 'var(--speaker-ring)' }} /> Create Breakout Room
            </div>
            <input
              type="text"
              required
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              placeholder="Room Alpha"
              style={darkInputStyle}
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
              <input
                type="checkbox"
                checked={enforce}
                onChange={(e) => setEnforce(e.target.checked)}
              />
              Enforce assigned participants only
            </label>
            <button type="submit" className="pill-btn pill-btn-primary" style={{ justifyContent: 'center', fontSize: 12 }}>
              Create Breakout
            </button>
          </form>

          {rooms.length > 0 && (
            <div style={darkCardStyle}>
              <div style={{ fontSize: 12, fontWeight: 700 }}>Host Controls</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  value={broadcastDraft}
                  onChange={(e) => setBroadcastDraft(e.target.value)}
                  placeholder="Broadcast to all rooms…"
                  style={{ ...darkInputStyle, flex: 1 }}
                />
                <button
                  type="button"
                  className="pill-btn"
                  style={darkGhostBtnStyle}
                  onClick={() => {
                    if (!broadcastDraft.trim()) return;
                    void breakoutsApi
                      .broadcast(meetingId, broadcastDraft.trim())
                      .then((res) => {
                        setBroadcastDraft('');
                        onInfo(`Broadcast sent to ${res.rooms_notified} room(s).`);
                      })
                      .catch((err) => onError(err instanceof ApiError ? err.message : 'Broadcast failed.'));
                  }}
                >
                  <Megaphone size={13} />
                </button>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="pill-btn"
                  style={{ ...darkGhostBtnStyle, flex: 1, justifyContent: 'center', fontSize: 11.5 }}
                  onClick={() =>
                    void breakoutsApi
                      .recall(meetingId, 15)
                      .then((r) => onInfo(`Recalled participants from ${r.rooms_notified} room(s).`))
                      .catch((err) => onError(err instanceof ApiError ? err.message : 'Recall failed.'))
                  }
                >
                  Recall All (15s)
                </button>
                <button
                  type="button"
                  className="pill-btn"
                  style={{ ...darkGhostBtnStyle, flex: 1, justifyContent: 'center', fontSize: 11.5, color: '#FCA5A5' }}
                  onClick={() =>
                    void breakoutsApi
                      .closeAll(meetingId)
                      .then(() => load())
                      .catch((err) => onError(err instanceof ApiError ? err.message : 'Close all failed.'))
                  }
                >
                  Close All
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {rooms.length === 0 ? (
        <div style={emptyDarkStyle}>No active breakout rooms.</div>
      ) : (
        rooms.map((room) => {
          const assigned = assignments[room.id] || [];
          const isCurrent = activeBreakoutId === room.id;
          return (
            <div key={room.id} style={darkCardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{room.name}</div>
                  <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)' }}>
                    {room.status} • {room.enforce_assignments ? 'Assigned only' : 'Open join'}
                  </div>
                </div>
                {room.status === 'open' && !isCurrent && (
                  <button
                    type="button"
                    className="pill-btn pill-btn-primary"
                    style={{ fontSize: 11.5, padding: '4px 10px' }}
                    onClick={() => void onJoinBreakout(room)}
                  >
                    Join
                  </button>
                )}
              </div>

              {isHostOrMod && room.status === 'open' && (
                <>
                  <button
                    type="button"
                    className="pill-btn"
                    style={{ ...darkGhostBtnStyle, fontSize: 11, padding: '3px 8px' }}
                    onClick={() =>
                      void breakoutsApi
                        .updatePolicy(meetingId, room.id, !room.enforce_assignments)
                        .then(() => load())
                    }
                  >
                    {room.enforce_assignments ? <Lock size={11} /> : <Unlock size={11} />}
                    {room.enforce_assignments ? 'Assigned Only (Switch to Open)' : 'Open (Switch to Assigned Only)'}
                  </button>

                  <div style={{ display: 'flex', gap: 4 }}>
                    <select
                      value={assignTargetUser[room.id] || ''}
                      onChange={(e) =>
                        setAssignTargetUser((prev) => ({ ...prev, [room.id]: e.target.value }))
                      }
                      style={{ ...darkInputStyle, flex: 1, padding: '4px 6px' }}
                    >
                      <option value="">Assign participant…</option>
                      {participants
                        .filter((p) => p.user_id)
                        .map((p) => (
                          <option key={p.id} value={p.user_id!}>
                            {p.display_name || p.guest_name || p.user_id}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      className="pill-btn"
                      style={{ ...darkGhostBtnStyle, fontSize: 11, padding: '4px 8px' }}
                      onClick={() => {
                        const uid = assignTargetUser[room.id];
                        if (!uid) return;
                        void breakoutsApi
                          .assign(meetingId, room.id, uid)
                          .then(() => load())
                          .catch((err) => onError(err instanceof ApiError ? err.message : 'Assign failed.'));
                      }}
                    >
                      Assign
                    </button>
                  </div>

                  {assigned.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {assigned.map((a) => {
                        const p = participants.find((item) => item.user_id === a.user_id);
                        return (
                          <span
                            key={a.user_id}
                            style={{
                              fontSize: 11,
                              padding: '2px 7px',
                              borderRadius: 9999,
                              background: 'rgba(255,255,255,0.1)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            {p?.display_name || a.user_id.slice(0, 6)}
                            <button
                              type="button"
                              onClick={() =>
                                void breakoutsApi
                                  .unassign(meetingId, room.id, a.user_id)
                                  .then(() => load())
                              }
                              style={{ border: 'none', background: 'transparent', color: '#FCA5A5', cursor: 'pointer', padding: 0 }}
                            >
                              ×
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })
      )}
    </div>
  );
};

interface RecordingsPanelProps {
  meetingId: string;
  isHostOrMod: boolean;
  refreshSignal: number;
  onError: (msg: string) => void;
}

export const RecordingsPanel: React.FC<RecordingsPanelProps> = ({
  meetingId,
  isHostOrMod,
  refreshSignal,
  onError,
}) => {
  const [recordings, setRecordings] = useState<RecordingRecord[]>([]);
  const [layout, setLayout] = useState('grid');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await recordingsApi.list(meetingId);
      setRecordings(list);
    } catch {
      // Ignore
    }
  }, [meetingId]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  const activeRec = recordings.find((r) => r.status === 'recording' || r.status === 'starting');

  return (
    <div style={panelWrapStyle}>
      {isHostOrMod && (
        <div style={darkCardStyle}>
          <div style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Film size={14} style={{ color: 'var(--speaker-ring)' }} /> Cloud Recording
          </div>
          {activeRec ? (
            <button
              type="button"
              disabled={busy}
              className="pill-btn"
              style={{ justifyContent: 'center', background: '#EF4444', color: '#fff', borderColor: '#EF4444' }}
              onClick={() => {
                setBusy(true);
                void recordingsApi
                  .stop(meetingId, activeRec.id)
                  .then(() => load())
                  .catch((err) => onError(err instanceof ApiError ? err.message : 'Stop recording failed.'))
                  .finally(() => setBusy(false));
              }}
            >
              <Square size={12} /> Stop Recording ({activeRec.status})
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 6 }}>
              <select
                value={layout}
                onChange={(e) => setLayout(e.target.value)}
                style={{ ...darkInputStyle, flex: 1 }}
              >
                <option value="grid">Grid Layout</option>
                <option value="speaker">Active Speaker</option>
                <option value="single-speaker">Single Speaker</option>
              </select>
              <button
                type="button"
                disabled={busy}
                className="pill-btn pill-btn-primary"
                onClick={() => {
                  setBusy(true);
                  void recordingsApi
                    .start(meetingId, layout)
                    .then(() => load())
                    .catch((err) => onError(err instanceof ApiError ? err.message : 'Start recording failed.'))
                    .finally(() => setBusy(false));
                }}
              >
                Start
              </button>
            </div>
          )}
        </div>
      )}

      {previewUrl && (
        <div style={darkCardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>Playback Preview</span>
            <button
              type="button"
              className="pill-btn"
              style={{ ...darkGhostBtnStyle, fontSize: 11, padding: '2px 8px' }}
              onClick={() => setPreviewUrl(null)}
            >
              Close
            </button>
          </div>
          <video
            src={previewUrl}
            controls
            autoPlay
            style={{ width: '100%', borderRadius: 10, maxHeight: 200, background: '#000' }}
          />
        </div>
      )}

      {recordings.length === 0 ? (
        <div style={emptyDarkStyle}>No recordings yet.</div>
      ) : (
        recordings.map((rec) => (
          <div key={rec.id} style={darkCardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                  {new Date(rec.started_at).toLocaleString()}
                </div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)' }}>
                  Status: {rec.status}
                  {rec.duration_secs ? ` • ${rec.duration_secs}s` : ''}
                  {rec.size_bytes ? ` • ${Math.max(1, Math.round(rec.size_bytes / 1024))} KB` : ''}
                </div>
              </div>
            </div>

            {rec.object_key && (
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="pill-btn"
                  style={{ ...darkGhostBtnStyle, flex: 1, justifyContent: 'center', fontSize: 11.5 }}
                  onClick={() =>
                    void recordingsApi
                      .getDownload(meetingId, rec.id, 'inline')
                      .then((res) => setPreviewUrl(res.stream_url))
                      .catch((err) => onError(err instanceof ApiError ? err.message : 'Stream URL unavailable.'))
                  }
                >
                  <Play size={12} /> Stream
                </button>
                <button
                  type="button"
                  className="pill-btn"
                  style={{ ...darkGhostBtnStyle, flex: 1, justifyContent: 'center', fontSize: 11.5 }}
                  onClick={() =>
                    void recordingsApi
                      .getDownload(meetingId, rec.id, 'attachment')
                      .then((res) => window.open(res.download_url, '_blank', 'noopener,noreferrer'))
                      .catch((err) => onError(err instanceof ApiError ? err.message : 'Download URL unavailable.'))
                  }
                >
                  <Download size={12} /> Download
                </button>
                {isHostOrMod && (
                  <button
                    type="button"
                    className="pill-btn"
                    style={{ ...darkGhostBtnStyle, color: '#FCA5A5', padding: '4px 8px' }}
                    onClick={() =>
                      void recordingsApi
                        .remove(meetingId, rec.id)
                        .then(() => load())
                        .catch((err) => onError(err instanceof ApiError ? err.message : 'Delete failed.'))
                    }
                    aria-label="Delete recording"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
};

interface AiPanelProps {
  meetingId: string;
  liveSpeechOn: boolean;
  onToggleLiveSpeech: () => void;
  refreshSignal: number;
  summarySignal: number;
  onError: (msg: string) => void;
}

export const AiPanel: React.FC<AiPanelProps> = ({
  meetingId,
  liveSpeechOn,
  onToggleLiveSpeech,
  refreshSignal,
  summarySignal,
  onError,
}) => {
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [summary, setSummary] = useState<MeetingSummary | null>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [generating, setGenerating] = useState(false);

  const loadTranscript = useCallback(async () => {
    try {
      const list = await aiApi.getTranscript(meetingId, 150);
      setSegments(list);
    } catch {
      // Ignore
    }
  }, [meetingId]);

  const loadSummary = useCallback(async () => {
    try {
      const s = await aiApi.getSummary(meetingId);
      setSummary(s);
    } catch {
      // Summary may not exist yet
    }
  }, [meetingId]);

  useEffect(() => {
    void loadTranscript();
  }, [loadTranscript, refreshSignal]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary, summarySignal]);

  const handleSendCaption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captionDraft.trim()) return;
    try {
      await aiApi.ingestCaption(meetingId, {
        text: captionDraft.trim(),
        is_final: true,
        language: 'en',
      });
      setCaptionDraft('');
      await loadTranscript();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Caption failed.');
    }
  };

  const handleExport = async (format: 'txt' | 'vtt') => {
    try {
      const text = await aiApi.downloadTranscriptText(meetingId, format);
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `transcript-${meetingId.slice(0, 8)}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Export failed.');
    }
  };

  const handleGenerateSummary = async () => {
    setGenerating(true);
    try {
      const s = await aiApi.generateSummary(meetingId, true);
      setSummary(s);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Failed generating meeting summary.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div style={panelWrapStyle}>
      <div style={darkCardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Captions size={14} style={{ color: 'var(--speaker-ring)' }} /> Live Captions
          </span>
          <button
            type="button"
            className={`pill-btn ${liveSpeechOn ? 'pill-btn-primary' : ''}`}
            style={liveSpeechOn ? { fontSize: 11.5, padding: '4px 10px' } : { ...darkGhostBtnStyle, fontSize: 11.5, padding: '4px 10px' }}
            onClick={onToggleLiveSpeech}
          >
            {liveSpeechOn ? 'Listening…' : 'Start Mic Captions'}
          </button>
        </div>

        <form onSubmit={handleSendCaption} style={{ display: 'flex', gap: 6 }}>
          <input
            type="text"
            value={captionDraft}
            onChange={(e) => setCaptionDraft(e.target.value)}
            placeholder="Log caption / note…"
            style={{ ...darkInputStyle, flex: 1 }}
          />
          <button type="submit" className="pill-btn pill-btn-primary" style={{ fontSize: 11.5, padding: '5px 10px' }}>
            Log
          </button>
        </form>
      </div>

      {/* AI Meeting Summary */}
      <div style={darkCardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={14} style={{ color: 'var(--speaker-ring)' }} /> AI Summary
          </span>
          <button
            type="button"
            disabled={generating}
            className="pill-btn pill-btn-primary"
            style={{ fontSize: 11.5, padding: '4px 10px' }}
            onClick={() => void handleGenerateSummary()}
          >
            {generating ? 'Summarizing…' : summary ? 'Refresh' : 'Summarize'}
          </button>
        </div>

        {summary ? (
          <div style={{ display: 'grid', gap: 6, fontSize: 12 }}>
            <div style={{ color: 'rgba(255,255,255,0.9)', lineHeight: 1.45 }}>{summary.summary}</div>
            {summary.key_points.length > 0 && (
              <div>
                <div style={{ fontWeight: 700, color: 'var(--speaker-ring)' }}>Key Points</div>
                {summary.key_points.map((kp, i) => (
                  <div key={i}>• {kp}</div>
                ))}
              </div>
            )}
            {summary.action_items.length > 0 && (
              <div>
                <div style={{ fontWeight: 700, color: 'var(--speaker-ring)' }}>Action Items</div>
                {summary.action_items.map((ai, i) => (
                  <div key={i}>□ {ai}</div>
                ))}
              </div>
            )}
            {summary.decisions.length > 0 && (
              <div>
                <div style={{ fontWeight: 700, color: 'var(--speaker-ring)' }}>Decisions</div>
                {summary.decisions.map((d, i) => (
                  <div key={i}>✓ {d}</div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.55)' }}>
            Click Summarize to generate AI summary from captions & chat.
          </div>
        )}
      </div>

      {/* Transcript Segments + Export */}
      <div style={darkCardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12.5, fontWeight: 700 }}>Transcript ({segments.length})</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className="pill-btn"
              style={{ ...darkGhostBtnStyle, fontSize: 11, padding: '2px 8px' }}
              onClick={() => void handleExport('txt')}
            >
              .txt
            </button>
            <button
              type="button"
              className="pill-btn"
              style={{ ...darkGhostBtnStyle, fontSize: 11, padding: '2px 8px' }}
              onClick={() => void handleExport('vtt')}
            >
              .vtt
            </button>
          </div>
        </div>
        <div style={{ display: 'grid', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
          {segments.length === 0 ? (
            <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.5)' }}>No transcript segments yet.</div>
          ) : (
            segments.map((seg) => (
              <div key={seg.id} style={{ fontSize: 12 }}>
                <span style={{ fontWeight: 600, color: 'var(--speaker-ring)' }}>{seg.speaker_name}: </span>
                <span style={{ color: 'rgba(255,255,255,0.9)' }}>{seg.text}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

const panelWrapStyle: React.CSSProperties = {
  flex: 1,
  overflowY: 'auto',
  padding: 14,
  display: 'grid',
  gap: 10,
  alignContent: 'start',
};

const darkCardStyle: React.CSSProperties = {
  padding: 12,
  borderRadius: 12,
  background: 'rgba(255,255,255,0.06)',
  border: '1px solid rgba(255,255,255,0.09)',
  display: 'grid',
  gap: 8,
};

const darkInputStyle: React.CSSProperties = {
  width: '100%',
  padding: '7px 10px',
  borderRadius: 9,
  border: '1px solid rgba(255,255,255,0.14)',
  background: 'rgba(255,255,255,0.07)',
  color: '#ffffff',
  fontSize: 12.5,
  outline: 'none',
};

const darkGhostBtnStyle: React.CSSProperties = {
  background: 'rgba(255,255,255,0.1)',
  color: '#ffffff',
  borderColor: 'rgba(255,255,255,0.14)',
};

const emptyDarkStyle: React.CSSProperties = {
  fontSize: 12,
  color: 'rgba(255,255,255,0.55)',
  textAlign: 'center',
  padding: 18,
};
