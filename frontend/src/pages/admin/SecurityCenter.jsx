import { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Download,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Lock,
  Activity,
  MonitorSmartphone,
  FileWarning,
  Loader2,
  Plus,
} from 'lucide-react';
import { securityService } from '../../services';
import toast from 'react-hot-toast';

export default function SecurityCenter() {
  const [data, setData] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [chainResult, setChainResult] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [newIncidentTitle, setNewIncidentTitle] = useState('');
  const [newIncidentSeverity, setNewIncidentSeverity] = useState('medium');

  const loadCenter = useCallback(async () => {
    try {
      setLoading(true);
      const [centerRes, incRes] = await Promise.all([
        securityService.getSecurityCenter(),
        securityService.getIncidents(),
      ]);
      setData(centerRes.data?.data || null);
      setIncidents(incRes.data?.data || []);
    } catch {
      toast.error('Failed to load Security Center data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCenter();
  }, [loadCenter]);

  const handleVerifyChain = async () => {
    setVerifying(true);
    try {
      const res = await securityService.verifyAuditChain(1000);
      setChainResult(res.data?.data || null);
      if (res.data?.data?.ok) {
        toast.success(res.data.data.message);
      } else {
        toast.error(res.data?.data?.message || 'Audit integrity issue detected!');
      }
    } catch {
      toast.error('Failed to verify audit log integrity.');
    } finally {
      setVerifying(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const res = await securityService.exportAuditCsv();
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'secure-team-audit-logs.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Audit log CSV downloaded.');
    } catch {
      toast.error('Failed to export audit logs.');
    }
  };

  const handleCreateIncident = async (e) => {
    e.preventDefault();
    if (newIncidentTitle.trim().length < 3) return;
    try {
      await securityService.createIncident({
        title: newIncidentTitle.trim(),
        severity: newIncidentSeverity,
        category: 'other',
      });
      setNewIncidentTitle('');
      toast.success('Security incident logged.');
      loadCenter();
    } catch {
      toast.error('Failed to create security incident.');
    }
  };

  const handleUpdateIncidentStatus = async (id, status) => {
    try {
      await securityService.updateIncident(id, { status });
      toast.success(`Incident marked ${status}.`);
      loadCenter();
    } catch {
      toast.error('Failed to update incident.');
    }
  };

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 64, color: 'var(--text-muted)' }}>
        <Loader2 size={32} className="animate-spin" style={{ margin: '0 auto 12px' }} />
        Loading Security Center metrics...
      </div>
    );
  }

  const m = data?.metrics || {};
  const cfg = data?.configuration || {};

  const kpis = [
    { label: 'Failed Logins (24h)', value: m.failedLogins24h ?? 0, icon: AlertTriangle, color: '#ef4444' },
    { label: 'Successful Logins (24h)', value: m.successfulLogins24h ?? 0, icon: CheckCircle2, color: '#10b981' },
    { label: 'Suspicious Events', value: m.suspiciousEvents ?? 0, icon: ShieldAlert, color: '#f59e0b' },
    { label: 'Active Sessions', value: m.activeSessionsCount ?? 0, icon: MonitorSmartphone, color: '#6366f1' },
    { label: 'Locked Accounts', value: m.lockedUsersCount ?? 0, icon: Lock, color: '#ef4444' },
    { label: 'Open Incidents', value: m.openIncidents ?? 0, icon: ShieldAlert, color: '#f59e0b' },
    { label: 'Quarantined Files', value: m.quarantinedFiles ?? 0, icon: FileWarning, color: '#a855f7' },
    { label: '2FA Adoption', value: `${m.twoFactorAdoptionPct ?? 0}%`, icon: ShieldCheck, color: '#10b981' },
  ];

  const postureItems = [
    { label: 'Strong JWT Secrets', ok: cfg.productionJwtStrong },
    { label: 'Email Delivery (SMTP / Gmail API)', ok: cfg.emailConfigured },
    { label: 'ClamAV Malware Scanner', ok: cfg.clamAvConfigured },
    { label: 'Redis Adapter / Distributed Limit', ok: cfg.redisConfigured },
    { label: 'AI Copilot Provider', ok: cfg.aiConfigured },
    { label: 'LiveKit Meetings Server', ok: cfg.meetingsConfigured },
    { label: 'E2EE Double Ratchet', ok: cfg.e2eeEnabled, note: 'Disabled pending audited lib' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 1280, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text)', margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldCheck size={28} color="var(--primary)" /> Enterprise Security Center
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', margin: '4px 0 0' }}>
            Real database-backed authentication, threat monitoring, audit integrity, and incident response
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={handleVerifyChain} disabled={verifying} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 14px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem' }}>
            <RefreshCw size={14} className={verifying ? 'animate-spin' : ''} /> Verify Audit Chain
          </button>
          <button onClick={handleExportCsv} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 14px', background: 'var(--bg-card)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem' }}>
            <Download size={14} /> Export CSV
          </button>
        </div>
      </div>

      {chainResult && (
        <div style={{
          padding: '14px 18px',
          borderRadius: 'var(--radius-lg)',
          border: `1px solid ${chainResult.ok ? 'var(--success)' : 'var(--danger)'}`,
          background: chainResult.ok ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
          fontSize: '0.85rem',
          color: 'var(--text)',
        }}>
          <strong>{chainResult.message}</strong>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 4 }}>{chainResult.note}</div>
        </div>
      )}

      {/* Real-data KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 14 }}>
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>{k.label}</span>
                <Icon size={18} color={k.color} />
              </div>
              <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--text)' }}>{k.value}</div>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 20 }}>
        {/* Configuration Posture */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 20 }}>
          <h3 style={{ margin: '0 0 14px', fontSize: '1rem', fontWeight: 700, color: 'var(--text)' }}>Security Configuration Posture</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {postureItems.map((item) => (
              <div key={item.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem', padding: '8px 10px', background: 'var(--bg-input)', borderRadius: 'var(--radius-sm)' }}>
                <span style={{ color: 'var(--text)' }}>{item.label}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700, fontSize: '0.75rem', color: item.ok ? 'var(--success)' : '#d97706' }}>
                  {item.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                  {item.ok ? 'Active' : (item.note || 'Not Configured')}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Security Incident Tracker */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 20 }}>
          <h3 style={{ margin: '0 0 14px', fontSize: '1rem', fontWeight: 700, color: 'var(--text)' }}>Security Incidents</h3>
          <form onSubmit={handleCreateIncident} style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="Log a new incident..."
              value={newIncidentTitle}
              onChange={(e) => setNewIncidentTitle(e.target.value)}
              style={{ flex: 1, minWidth: 180, padding: '8px 12px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)', fontSize: '0.85rem' }}
            />
            <select value={newIncidentSeverity} onChange={(e) => setNewIncidentSeverity(e.target.value)} style={{ padding: '8px 10px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)', fontSize: '0.8rem' }}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <button type="submit" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '8px 12px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>
              <Plus size={14} /> Add
            </button>
          </form>

          {incidents.length === 0 ? (
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: 0 }}>No security incidents recorded.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 300, overflowY: 'auto' }}>
              {incidents.map((inc) => (
                <div key={inc._id} style={{ padding: 12, background: 'var(--bg-input)', borderRadius: 'var(--radius)', border: '1px solid var(--border)', fontSize: '0.82rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong style={{ color: 'var(--text)' }}>{inc.title}</strong>
                    <span style={{ fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 700, color: inc.severity === 'critical' || inc.severity === 'high' ? 'var(--danger)' : '#d97706' }}>{inc.severity}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, gap: 8 }}>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Status: {inc.status} · Risk {inc.riskScore}/100</span>
                    {inc.status !== 'closed' && (
                      <button onClick={() => handleUpdateIncidentStatus(inc._id, 'closed')} style={{ padding: '4px 8px', fontSize: '0.72rem', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--text)', cursor: 'pointer' }}>
                        Close
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent High/Critical Audit Events */}
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 20 }}>
        <h3 style={{ margin: '0 0 14px', fontSize: '1rem', fontWeight: 700, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Activity size={18} color="var(--primary)" /> Recent High-Severity Audit Events
        </h3>
        {(!data?.recentHighEvents || data.recentHighEvents.length === 0) ? (
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: 0 }}>No high or critical severity events recorded.</p>
        ) : (
          <div className="table-responsive">
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)' }}>
                  <th style={{ padding: 8 }}>Action</th>
                  <th style={{ padding: 8 }}>Actor</th>
                  <th style={{ padding: 8 }}>Severity</th>
                  <th style={{ padding: 8 }}>IP</th>
                  <th style={{ padding: 8 }}>Time</th>
                </tr>
              </thead>
              <tbody>
                {data.recentHighEvents.map((ev) => (
                  <tr key={ev._id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: 8, fontFamily: 'monospace', color: 'var(--text)' }}>{ev.action}</td>
                    <td style={{ padding: 8, color: 'var(--text-muted)' }}>{ev.actorEmail || ev.actor?.email || 'system'}</td>
                    <td style={{ padding: 8, color: 'var(--danger)', fontWeight: 700, textTransform: 'uppercase' }}>{ev.severity}</td>
                    <td style={{ padding: 8, color: 'var(--text-muted)' }}>{ev.ip || '-'}</td>
                    <td style={{ padding: 8, color: 'var(--text-muted)' }}>{new Date(ev.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
