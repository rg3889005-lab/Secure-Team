import { useState, useEffect, useCallback, useRef } from 'react';
import { Video, VideoOff, Mic, MicOff, Plus, Calendar, Copy, Check, AlertCircle } from 'lucide-react';
import { meetingService, projectService } from '../../services';
import toast from 'react-hot-toast';

export default function Meetings() {
  const [meetings, setMeetings] = useState([]);
  const [projects, setProjects] = useState([]);
  const [mediaConfigured, setMediaConfigured] = useState(false);
  const [title, setTitle] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [projectId, setProjectId] = useState('');
  const [copiedId, setCopiedId] = useState(null);

  // Local WebRTC media preview (camera/mic check — never fakes remote participants)
  const videoRef = useRef(null);
  const [localStream, setLocalStream] = useState(null);
  const [camOn, setCamOn] = useState(false);
  const [micOn, setMicOn] = useState(false);

  const loadMeetings = useCallback(async () => {
    try {
      const res = await meetingService.getMeetings();
      setMeetings(res.data?.data || []);
      setMediaConfigured(Boolean(res.data?.mediaServerConfigured));
    } catch {}
  }, []);

  useEffect(() => {
    loadMeetings();
    projectService.getMyProjects().then((r) => setProjects(r.data?.data || r.data?.projects || [])).catch(() => {});
    return () => {
      if (localStream) localStream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const toggleMediaPreview = async () => {
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
      setLocalStream(null);
      setCamOn(false);
      setMicOn(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      setLocalStream(stream);
      setCamOn(true);
      setMicOn(true);
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch {
      toast.error('Camera/microphone permission denied or unavailable on this device.');
    }
  };

  const handleSchedule = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await meetingService.createMeeting({ title: title.trim(), scheduledAt: scheduledAt || new Date().toISOString(), projectId: projectId || null });
      setTitle('');
      setScheduledAt('');
      toast.success('Meeting scheduled!');
      loadMeetings();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to schedule meeting.');
    }
  };

  const copyLink = async (m) => {
    const link = `${window.location.origin}/meetings?room=${m.roomCode}`;
    await navigator.clipboard.writeText(link).catch(() => {});
    setCopiedId(m._id);
    toast.success('Meeting link copied!');
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 1100, margin: '0 auto' }}>
      <div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text)', margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
          <Video size={26} color="var(--primary)" /> Meetings & Video Rooms
        </h1>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', margin: '4px 0 0' }}>
          Schedule team meetings, copy join links, and test local WebRTC camera & mic devices
        </p>
      </div>

      {!mediaConfigured && (
        <div style={{ padding: 14, borderRadius: 'var(--radius-lg)', border: '1px solid rgba(245,158,11,0.4)', background: 'rgba(245,158,11,0.08)', display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: '0.84rem', color: 'var(--text)' }}>
          <AlertCircle size={18} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            <strong>LiveKit / TURN Server Not Configured:</strong> Meeting scheduling and local camera/mic checks work now. Multi-user internet video calls & recording require setting <code>LIVEKIT_URL</code>, <code>LIVEKIT_API_KEY</code>, and <code>LIVEKIT_API_SECRET</code> on the backend.
          </span>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 18 }}>
        {/* Schedule Form */}
        <form onSubmit={handleSchedule} style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Calendar size={16} color="var(--primary)" /> Schedule Meeting
          </h3>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sprint Standup / Design Review" style={{ padding: '10px 12px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)' }} />
          <input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} style={{ padding: '10px 12px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)' }} />
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} style={{ padding: '10px 12px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)' }}>
            <option value="">Personal / General</option>
            {projects.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
          </select>
          <button type="submit" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '10px 16px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', fontWeight: 600, cursor: 'pointer', minHeight: 42 }}>
            <Plus size={16} /> Schedule Meeting
          </button>
        </form>

        {/* Local Device Check */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--text)' }}>Device Preview (WebRTC)</h3>
          <div style={{ background: '#0f172a', borderRadius: 'var(--radius)', aspectRatio: '16/9', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {localStream ? (
              <video ref={videoRef} autoPlay muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <span style={{ color: '#94a3b8', fontSize: '0.82rem' }}>Camera preview off</span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={toggleMediaPreview} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: localStream ? 'var(--danger)' : 'var(--primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600 }}>
              {camOn ? <VideoOff size={14} /> : <Video size={14} />} {localStream ? 'Stop Preview' : 'Test Camera & Mic'}
            </button>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.78rem', color: micOn ? 'var(--success)' : 'var(--text-muted)' }}>
              {micOn ? <Mic size={14} /> : <MicOff size={14} />} {micOn ? 'Mic Ready' : 'Mic Off'}
            </span>
          </div>
        </div>
      </div>

      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 20 }}>
        <h3 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 700, color: 'var(--text)' }}>Scheduled Meetings</h3>
        {meetings.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>No meetings scheduled yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {meetings.map((m) => (
              <div key={m._id} style={{ padding: 12, borderRadius: 'var(--radius)', background: 'var(--bg-input)', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--text)', fontSize: '0.9rem' }}>{m.title}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {new Date(m.scheduledAt).toLocaleString()} · {m.durationMinutes} min · Room: <code>{m.roomCode}</code>
                  </div>
                </div>
                <button onClick={() => copyLink(m)} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 12px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', color: 'var(--text)', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600 }}>
                  {copiedId === m._id ? <Check size={13} /> : <Copy size={13} />} {copiedId === m._id ? 'Copied' : 'Copy Link'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
