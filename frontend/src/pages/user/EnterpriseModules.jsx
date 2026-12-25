import { useState, useEffect } from 'react';
import {
  FileText,
  PenTool,
  Video,
  KeyRound,
  Lock,
  Workflow,
  CreditCard,
  GitBranch,
  Database,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
  Wifi,
} from 'lucide-react';
import api from '../../services/api';

export default function EnterpriseModules() {
  const [checks, setChecks] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const base = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api(?:\/v\d+)?\/?$/, '');
    fetch(`${base}/ready`)
      .then((r) => r.json())
      .then((data) => setChecks(data?.checks || {}))
      .catch(() => api.get('/ai/status').then((r) => setChecks({ ai: r.data?.data?.configured ? 'configured' : 'disabled' })).catch(() => setChecks({})))
      .finally(() => setLoading(false));
  }, []);

  const modules = [
    {
      name: 'AI Copilot (RAG Grounded)',
      icon: Sparkles,
      active: checks?.ai === 'configured',
      route: '/ai',
      env: 'GEMINI_API_KEY, OPENAI_API_KEY, or OLLAMA_URL',
      note: 'Backend adapter & prompt-injection guardrails implemented. Configure any 1 provider key to activate.',
    },
    {
      name: 'Email Invitations (SMTP / Gmail API)',
      icon: CheckCircle2,
      active: checks?.email === 'configured',
      route: '/invitations',
      env: 'EMAIL_PROVIDER=gmail_api + GMAIL_API_* (Render Free HTTPS)',
      note: 'In-app notifications & shareable 48h links always work even when email is unconfigured.',
    },
    {
      name: 'Redis Scaling & BullMQ Queues',
      icon: Database,
      active: checks?.redis === 'configured',
      env: 'REDIS_URL',
      note: 'Enables distributed rate limiting, Socket.IO multi-instance adapter, and background automation workers.',
    },
    {
      name: 'Video & Audio Meetings (Scheduler + Local WebRTC)',
      icon: Video,
      active: true,
      route: '/meetings',
      env: 'Optional: LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET',
      note: 'Scheduling, room codes, notes, and local camera/mic preview are live. Remote multi-user SFU calls require LiveKit/TURN.',
    },
    {
      name: 'Documents & Version History (Markdown)',
      icon: FileText,
      active: true,
      route: '/documents',
      env: 'Optional real-time CRDT: @tiptap/react, yjs, y-websocket',
      note: 'Permission-scoped Markdown docs, folders, auto-versioning (30 snapshots), restore & export are live. Real-time CRDT is optional.',
    },
    {
      name: 'Collaborative Whiteboard (HTML5 Canvas)',
      icon: PenTool,
      active: true,
      route: '/whiteboard',
      env: 'Optional upgrade: @excalidraw/excalidraw',
      note: 'Touch/desktop canvas (pen, box, line, undo, PNG export, MongoDB persistence) is live. Excalidraw sync is optional.',
    },
    {
      name: 'End-to-End Encrypted Messaging (E2EE)',
      icon: Lock,
      active: false,
      env: 'FEATURE_E2EE=false (Safety Lock)',
      note: 'Intentionally disabled until an independently audited Double Ratchet protocol library is reviewed.',
    },
    {
      name: 'WebAuthn Passkeys & Enterprise SSO',
      icon: KeyRound,
      active: false,
      env: 'Optional: @simplewebauthn/server, OIDC/SAML IdP',
      note: 'Requires IdP credentials. TOTP 2FA + bcrypt recovery codes are already live in My Profile.',
    },
    {
      name: 'Visual Workflow Automations',
      icon: Workflow,
      active: false,
      env: 'Optional: reactflow + REDIS_URL (BullMQ)',
      note: 'Requires queue infrastructure for reliable retries & loop-safe execution.',
    },
    {
      name: 'SaaS Billing Webhooks (Test Mode)',
      icon: CreditCard,
      active: false,
      env: 'STRIPE_SECRET_KEY / RAZORPAY_KEY_ID',
      note: 'Plan entitlements (Free/Pro/Enterprise) are already modeled in Organization.subscription.',
    },
    {
      name: 'GitHub & Calendar OAuth Integrations',
      icon: GitBranch,
      active: false,
      env: 'GITHUB_APP_ID / GOOGLE_CALENDAR_OAUTH',
      note: 'Requires external OAuth apps and webhook signature verification secrets.',
    },
    {
      name: 'Progressive Web App (PWA)',
      icon: Wifi,
      active: true,
      env: 'manifest.webmanifest + safe sw.js',
      note: 'Installable on Android/desktop. Caches app shell only — never private API responses or tokens.',
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 1200, margin: '0 auto' }}>
      <div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text)', margin: 0 }}>
          Enterprise Modules & Readiness
        </h1>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', margin: '4px 0 0' }}>
          Honest live status of optional infrastructure, feature flags, and setup requirements (zero fake functionality)
        </p>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
          <Loader2 size={28} className="animate-spin" style={{ margin: '0 auto 10px' }} /> Checking backend readiness...
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 310px), 1fr))', gap: 16 }}>
          {modules.map((mod) => {
            const Icon = mod.icon;
            return (
              <div key={mod.name} style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: 'var(--text)', fontSize: '0.92rem' }}>
                    <Icon size={18} color="var(--primary)" /> {mod.name}
                  </div>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.7rem', fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: mod.active ? 'rgba(16,185,129,0.12)' : 'rgba(245,158,11,0.12)', color: mod.active ? 'var(--success)' : '#d97706', whiteSpace: 'nowrap' }}>
                    {mod.active ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                    {mod.active ? 'Active' : 'Setup Req.'}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>{mod.note}</p>
                <div style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: 'var(--text-light)', background: 'var(--bg-input)', padding: '6px 8px', borderRadius: 6, wordBreak: 'break-word' }}>
                  {mod.env}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
