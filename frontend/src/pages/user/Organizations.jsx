import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Building2,
  Plus,
  CheckCircle2,
  Shield,
  ArrowRightLeft,
  UserPlus,
  Copy,
  Check,
  Loader2,
  Lock,
} from 'lucide-react';
import { organizationService } from '../../services';
import toast from 'react-hot-toast';

export default function Organizations() {
  const [searchParams] = useSearchParams();
  const [orgs, setOrgs] = useState([]);
  const [matrix, setMatrix] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const [selectedOrg, setSelectedOrg] = useState(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('member');
  const [inviteLink, setInviteLink] = useState('');
  const [copied, setCopied] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [orgRes, matrixRes] = await Promise.all([
        organizationService.getMyOrganizations(),
        organizationService.getPermissionMatrix(),
      ]);
      const list = orgRes.data?.data || [];
      setOrgs(list);
      setMatrix(matrixRes.data?.data || null);
      if (list.length > 0 && !selectedOrg) {
        setSelectedOrg(list.find((o) => o.isActiveWorkspace) || list[0]);
      }
    } catch {
      toast.error('Failed to load organizations.');
    } finally {
      setLoading(false);
    }
  }, [selectedOrg]);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    const token = searchParams.get('inviteToken');
    if (!token) return;
    organizationService
      .acceptInvitation(token)
      .then((res) => {
        toast.success(res.data?.message || 'Joined organization!');
        loadData();
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to accept organization invitation.');
      });
  }, [searchParams]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (name.trim().length < 2) return;
    setCreating(true);
    try {
      await organizationService.createOrganization({ name: name.trim(), description: description.trim() });
      toast.success('Organization workspace created!');
      setName('');
      setDescription('');
      setShowCreate(false);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create organization.');
    } finally {
      setCreating(false);
    }
  };

  const handleSwitch = async (org) => {
    try {
      await organizationService.switchOrganization(org._id);
      toast.success(`Switched to "${org.name}"`);
      setSelectedOrg(org);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to switch workspace.');
    }
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!selectedOrg) return;
    try {
      const res = await organizationService.inviteMember(selectedOrg._id, { email: inviteEmail, role: inviteRole });
      setInviteLink(res.data?.data?.inviteUrl || '');
      if (res.data?.emailSent) {
        toast.success(res.data.message);
      } else {
        toast(res.data?.message || 'Invitation created — share the invite link below.', { icon: '⚠️', duration: 6000 });
      }
      setInviteEmail('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to invite member.');
    }
  };

  const copyLink = async () => {
    if (!inviteLink) return;
    await navigator.clipboard.writeText(inviteLink).catch(() => {});
    setCopied(true);
    toast.success('Organization invite link copied!');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 1200, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text)', margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
            <Building2 size={26} color="var(--primary)" /> Organizations & Workspaces
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', margin: '4px 0 0' }}>
            Multi-tenant workspace isolation, role-based access matrix, and organization invitations
          </p>
        </div>
        <button
          onClick={() => setShowCreate((v) => !v)}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 18px',
            background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)',
            fontWeight: 600, cursor: 'pointer', minHeight: 44,
          }}
        >
          <Plus size={18} /> New Organization
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          style={{
            background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)',
            padding: 20, display: 'flex', flexDirection: 'column', gap: 12,
          }}
        >
          <h3 style={{ margin: 0, color: 'var(--text)', fontSize: '1rem', fontWeight: 700 }}>Create Organization Workspace</h3>
          <input
            type="text"
            required
            placeholder="Organization Name (e.g. Acme Security Labs)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ padding: '10px 14px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)' }}
          />
          <input
            type="text"
            placeholder="Short description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            style={{ padding: '10px 14px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)' }}
          />
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" onClick={() => setShowCreate(false)} style={{ padding: '8px 14px', background: 'transparent', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text-muted)', cursor: 'pointer' }}>Cancel</button>
            <button type="submit" disabled={creating} style={{ padding: '8px 16px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', fontWeight: 600, cursor: 'pointer' }}>
              {creating ? 'Creating...' : 'Create Workspace'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
          <Loader2 size={28} className="animate-spin" style={{ margin: '0 auto 10px' }} /> Loading organizations...
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: 16 }}>
          {orgs.length === 0 ? (
            <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 28, color: 'var(--text-muted)' }}>
              No organizations found yet. Create one above or run the migration script.
            </div>
          ) : (
            orgs.map((org) => (
              <div
                key={org._id}
                style={{
                  background: 'var(--bg-card)',
                  border: `1px solid ${org.isActiveWorkspace ? 'var(--primary)' : 'var(--border)'}`,
                  borderRadius: 'var(--radius-lg)',
                  padding: 20,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', gap: 8 }}>
                  <div>
                    <h3 style={{ margin: 0, color: 'var(--text)', fontSize: '1.05rem', fontWeight: 700 }}>{org.name}</h3>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>/{org.slug}</span>
                  </div>
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'var(--primary-light)', color: 'var(--primary)', textTransform: 'uppercase' }}>
                    {org.myRole}
                  </span>
                </div>
                {org.description && <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>{org.description}</p>}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Plan: <strong>{org.subscription?.plan || 'free'}</strong></span>
                  {org.isActiveWorkspace ? (
                    <span style={{ fontSize: '0.8rem', color: 'var(--success)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <CheckCircle2 size={14} /> Active
                    </span>
                  ) : (
                    <button onClick={() => handleSwitch(org)} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 12px', background: 'var(--bg-hover)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', color: 'var(--text)', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
                      <ArrowRightLeft size={13} /> Switch
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Invite to Selected Organization */}
      {selectedOrg && (
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 24 }}>
          <h3 style={{ margin: '0 0 14px', fontSize: '1rem', fontWeight: 700, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <UserPlus size={18} color="var(--primary)" /> Invite Member to {selectedOrg.name}
          </h3>
          <form onSubmit={handleInvite} style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <input
              type="email"
              required
              placeholder="teammate@company.com"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              style={{ flex: 1, minWidth: 220, padding: '10px 14px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)' }}
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value)}
              style={{ padding: '10px 14px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)' }}
            >
              <option value="member">Member</option>
              <option value="team-lead">Team Lead</option>
              <option value="project-manager">Project Manager</option>
              <option value="security-admin">Security Admin</option>
              <option value="org-admin">Org Admin</option>
              <option value="guest">Guest</option>
              <option value="viewer">Read-Only Viewer</option>
            </select>
            <button type="submit" style={{ padding: '10px 18px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', fontWeight: 600, cursor: 'pointer', minHeight: 42 }}>
              Invite
            </button>
          </form>
          {inviteLink && (
            <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
              <input readOnly value={inviteLink} style={{ flex: 1, minWidth: 0, padding: '8px 12px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)', fontSize: '0.8rem', fontFamily: 'monospace' }} />
              <button type="button" onClick={copyLink} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: copied ? 'var(--success)' : 'var(--primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>
                {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Enterprise RBAC Permission Matrix */}
      {matrix && (
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 24 }}>
          <h3 style={{ margin: '0 0 14px', fontSize: '1rem', fontWeight: 700, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Shield size={18} color="var(--primary)" /> Enterprise RBAC Role Definitions
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))', gap: 12 }}>
            {Object.entries(matrix.defaultRoles || {}).map(([key, role]) => (
              <div key={key} style={{ padding: 14, borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)' }}>
                <div style={{ fontWeight: 700, color: 'var(--text)', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Lock size={13} color="var(--primary)" /> {role.label}
                </div>
                <p style={{ margin: '4px 0 8px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>{role.description}</p>
                <div style={{ fontSize: '0.72rem', color: 'var(--primary)', fontWeight: 600 }}>
                  {role.permissions.length} permissions granted
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
