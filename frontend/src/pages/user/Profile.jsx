import { useState, useEffect, useCallback } from 'react';
import { User, Mail, Shield, Building, KeyRound, Check, Loader2, MonitorSmartphone, LogOut, ShieldCheck, History } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { userService, securityService } from '../../services';
import toast from 'react-hot-toast';

export default function Profile() {
  const { user, updateUser } = useAuth();

  const [profileData, setProfileData] = useState({
    name: user?.name || '',
    department: user?.department || 'Engineering',
    bio: user?.bio || '',
  });
  const [profileLoading, setProfileLoading] = useState(false);

  // Change Password state
  const [passData, setPassData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passLoading, setPassLoading] = useState(false);

  // 2FA & Active Sessions state
  const [sessions, setSessions] = useState([]);
  const [loginHistory, setLoginHistory] = useState([]);
  const [twoFactorSetup, setTwoFactorSetup] = useState(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState([]);

  const loadSecurityData = useCallback(async () => {
    try {
      const [sessRes, histRes] = await Promise.all([
        securityService.getMySessions(),
        securityService.getMyLoginHistory(),
      ]);
      setSessions(sessRes.data?.data || []);
      setLoginHistory(histRes.data?.data || []);
    } catch {}
  }, []);

  useEffect(() => {
    loadSecurityData();
  }, [loadSecurityData]);

  const handleStart2FA = async () => {
    try {
      const res = await securityService.setupTwoFactor();
      setTwoFactorSetup(res.data?.data || null);
      toast.success('Add the secret key to Google Authenticator, then enter a 6-digit code.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to start 2FA setup.');
    }
  };

  const handleEnable2FA = async (e) => {
    e.preventDefault();
    try {
      const res = await securityService.enableTwoFactor(twoFactorCode);
      setRecoveryCodes(res.data?.data?.recoveryCodes || []);
      setTwoFactorSetup(null);
      setTwoFactorCode('');
      updateUser({ twoFactorEnabled: true });
      toast.success('Two-factor authentication enabled!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Invalid authenticator code.');
    }
  };

  const handleRevokeSession = async (sessionId) => {
    try {
      await securityService.revokeMySession(sessionId);
      toast.success('Device session revoked.');
      loadSecurityData();
    } catch {
      toast.error('Failed to revoke session.');
    }
  };

  const handleLogoutAll = async () => {
    if (!window.confirm('Log out from all devices including this one?')) return;
    try {
      await securityService.logoutAllDevices();
      toast.success('All sessions revoked.');
      window.location.href = '/login';
    } catch {
      toast.error('Failed to log out all devices.');
    }
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setProfileLoading(true);
    try {
      const res = await userService.updateProfile(profileData);
      updateUser(res.data?.user || profileData);
      toast.success('Profile details updated');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update profile');
    } finally {
      setProfileLoading(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (passData.newPassword.length < 8) {
      toast.error('New password must be at least 8 characters');
      return;
    }
    if (passData.newPassword !== passData.confirmPassword) {
      toast.error('New passwords do not match');
      return;
    }

    setPassLoading(true);
    try {
      await userService.changePassword({
        currentPassword: passData.currentPassword,
        newPassword: passData.newPassword,
      });
      toast.success('Password changed successfully');
      setPassData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to change password');
    } finally {
      setPassLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 900 }}>
      <div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text)', margin: '0 0 6px 0' }}>
          Account Settings
        </h1>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', margin: 0 }}>
          Manage your personal workspace identity, credentials, and security preferences
        </p>
      </div>

      {/* Account Info Card */}
      <div style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-xl)',
        padding: 'clamp(18px, 4vw, 28px)',
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 20,
        boxShadow: 'var(--shadow-sm)'
      }}>
        <div style={{
          width: 72,
          height: 72,
          borderRadius: '50%',
          background: 'linear-gradient(135deg, var(--primary) 0%, var(--secondary) 100%)',
          color: '#fff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '1.75rem',
          fontWeight: 800,
          boxShadow: 'var(--shadow-glow)'
        }}>
          {user?.name?.[0]?.toUpperCase() || 'U'}
        </div>

        <div>
          <h2 style={{ margin: '0 0 4px 0', fontSize: '1.35rem', fontWeight: 800, color: 'var(--text)' }}>
            {user?.name || 'Workspace Member'}
          </h2>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Mail size={14} /> {user?.email}
            </span>
            <span style={{
              fontSize: '0.75rem',
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: 4,
              background: user?.role === 'admin' ? 'rgba(99,102,241,0.15)' : 'var(--bg-hover)',
              color: user?.role === 'admin' ? 'var(--primary)' : 'var(--text-muted)',
              textTransform: 'uppercase'
            }}>
              {user?.role || 'MEMBER'}
            </span>
          </div>
        </div>
      </div>

      {/* Forms Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 24 }}>
        {/* Profile Information Form */}
        <div style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-xl)',
          padding: 'clamp(18px, 4vw, 28px)',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: '0 0 18px 0', color: 'var(--text)' }}>
            Profile Details
          </h3>

          <form onSubmit={handleUpdateProfile} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text)', marginBottom: 6 }}>
                Full Name
              </label>
              <input
                type="text"
                required
                value={profileData.name}
                onChange={(e) => setProfileData({ ...profileData, name: e.target.value })}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  fontSize: '0.9rem',
                  color: 'var(--text)',
                  boxSizing: 'border-box',
                  outline: 'none'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text)', marginBottom: 6 }}>
                Department
              </label>
              <select
                value={profileData.department}
                onChange={(e) => setProfileData({ ...profileData, department: e.target.value })}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  fontSize: '0.9rem',
                  color: 'var(--text)',
                  boxSizing: 'border-box',
                  outline: 'none'
                }}
              >
                <option value="Engineering">Engineering</option>
                <option value="Product">Product</option>
                <option value="Design">Design</option>
                <option value="Marketing">Marketing</option>
                <option value="Operations">Operations</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text)', marginBottom: 6 }}>
                Short Bio
              </label>
              <textarea
                rows={3}
                placeholder="A few words about your role and responsibilities..."
                value={profileData.bio}
                onChange={(e) => setProfileData({ ...profileData, bio: e.target.value })}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  fontSize: '0.9rem',
                  color: 'var(--text)',
                  boxSizing: 'border-box',
                  outline: 'none',
                  fontFamily: 'inherit'
                }}
              />
            </div>

            <button
              type="submit"
              disabled={profileLoading}
              style={{
                alignSelf: 'flex-start',
                minHeight: 44,
                padding: '10px 20px',
                background: 'var(--primary)',
                color: '#fff',
                border: 'none',
                borderRadius: 'var(--radius)',
                fontWeight: 600,
                fontSize: '0.875rem',
                cursor: profileLoading ? 'not-allowed' : 'pointer',
                opacity: profileLoading ? 0.7 : 1,
                boxShadow: 'var(--shadow-glow)'
              }}
            >
              {profileLoading ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </div>

        {/* Change Password Form */}
        <div style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-xl)',
          padding: 'clamp(18px, 4vw, 28px)',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: '0 0 18px 0', color: 'var(--text)' }}>
            Security & Password
          </h3>

          <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text)', marginBottom: 6 }}>
                Current Password
              </label>
              <input
                type="password"
                required
                placeholder="••••••••"
                value={passData.currentPassword}
                onChange={(e) => setPassData({ ...passData, currentPassword: e.target.value })}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  fontSize: '0.9rem',
                  color: 'var(--text)',
                  boxSizing: 'border-box',
                  outline: 'none'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text)', marginBottom: 6 }}>
                New Password
              </label>
              <input
                type="password"
                required
                placeholder="At least 8 characters"
                value={passData.newPassword}
                onChange={(e) => setPassData({ ...passData, newPassword: e.target.value })}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  fontSize: '0.9rem',
                  color: 'var(--text)',
                  boxSizing: 'border-box',
                  outline: 'none'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text)', marginBottom: 6 }}>
                Confirm New Password
              </label>
              <input
                type="password"
                required
                placeholder="Re-enter new password"
                value={passData.confirmPassword}
                onChange={(e) => setPassData({ ...passData, confirmPassword: e.target.value })}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  fontSize: '0.9rem',
                  color: 'var(--text)',
                  boxSizing: 'border-box',
                  outline: 'none'
                }}
              />
            </div>

            <button
              type="submit"
              disabled={passLoading}
              style={{
                alignSelf: 'flex-start',
                minHeight: 44,
                padding: '10px 20px',
                background: 'var(--bg-hover)',
                color: 'var(--text)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius)',
                fontWeight: 600,
                fontSize: '0.875rem',
                cursor: passLoading ? 'not-allowed' : 'pointer'
              }}
            >
              {passLoading ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      </div>

      {/* Two-Factor Authentication (TOTP) */}
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-xl)', padding: 'clamp(18px, 4vw, 28px)', boxShadow: 'var(--shadow-sm)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={18} color="var(--primary)" /> Two-Factor Authentication (TOTP)
          </h3>
          <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '3px 10px', borderRadius: 999, background: user?.twoFactorEnabled ? 'rgba(16,185,129,0.12)' : 'rgba(245,158,11,0.12)', color: user?.twoFactorEnabled ? 'var(--success)' : '#d97706' }}>
            {user?.twoFactorEnabled ? 'Enabled' : 'Disabled'}
          </span>
        </div>

        {!user?.twoFactorEnabled && !twoFactorSetup && (
          <button onClick={handleStart2FA} style={{ padding: '10px 18px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer', minHeight: 44 }}>
            Enable Google Authenticator 2FA
          </button>
        )}

        {twoFactorSetup && (
          <form onSubmit={handleEnable2FA} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Enter this setup key in Google Authenticator / Authy:
              <div style={{ marginTop: 6, padding: 10, background: 'var(--bg-input)', borderRadius: 'var(--radius)', fontFamily: 'monospace', fontWeight: 700, color: 'var(--text)', wordBreak: 'break-all' }}>
                {twoFactorSetup.secret}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                type="text"
                required
                placeholder="6-digit code"
                value={twoFactorCode}
                onChange={(e) => setTwoFactorCode(e.target.value)}
                style={{ flex: 1, minWidth: 160, padding: '10px 14px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)', fontFamily: 'monospace' }}
              />
              <button type="submit" style={{ padding: '10px 18px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', fontWeight: 600, cursor: 'pointer' }}>
                Verify & Enable
              </button>
            </div>
          </form>
        )}

        {recoveryCodes.length > 0 && (
          <div style={{ marginTop: 14, padding: 14, borderRadius: 'var(--radius)', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.4)' }}>
            <strong style={{ fontSize: '0.85rem', color: '#d97706' }}>Save your one-time recovery codes now:</strong>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 8, marginTop: 8, fontFamily: 'monospace', fontSize: '0.82rem', color: 'var(--text)' }}>
              {recoveryCodes.map((c) => <span key={c}>{c}</span>)}
            </div>
          </div>
        )}
      </div>

      {/* Active Sessions & Login History */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 24 }}>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-xl)', padding: 'clamp(18px, 4vw, 24px)', boxShadow: 'var(--shadow-sm)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 8 }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <MonitorSmartphone size={18} color="var(--primary)" /> Active Sessions
            </h3>
            <button onClick={handleLogoutAll} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '6px 10px', fontSize: '0.75rem', background: 'transparent', border: '1px solid var(--danger)', color: 'var(--danger)', borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontWeight: 600 }}>
              <LogOut size={12} /> Logout All
            </button>
          </div>
          {sessions.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>No tracked sessions yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {sessions.map((s) => (
                <div key={s._id} style={{ padding: 10, background: 'var(--bg-input)', borderRadius: 'var(--radius)', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: '0.8rem' }}>
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--text)' }}>{s.deviceLabel}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>IP: {s.ip || 'unknown'} · {new Date(s.lastActiveAt).toLocaleString()}</div>
                  </div>
                  <button onClick={() => handleRevokeSession(s._id)} style={{ padding: '4px 8px', fontSize: '0.72rem', background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--danger)', borderRadius: 4, cursor: 'pointer' }}>Revoke</button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-xl)', padding: 'clamp(18px, 4vw, 24px)', boxShadow: 'var(--shadow-sm)' }}>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 14px', color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <History size={18} color="var(--primary)" /> Recent Login History
          </h3>
          {loginHistory.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>No login events recorded yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 240, overflowY: 'auto' }}>
              {loginHistory.slice(0, 10).map((ev) => (
                <div key={ev._id} style={{ padding: 10, background: 'var(--bg-input)', borderRadius: 'var(--radius)', border: '1px solid var(--border)', fontSize: '0.78rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text)', fontWeight: 600 }}>
                    <span>{ev.outcome} ({ev.provider})</span>
                    {ev.isSuspicious && <span style={{ color: 'var(--danger)' }}>Suspicious · {ev.riskScore}</span>}
                  </div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>IP: {ev.ip || '-'} · {new Date(ev.createdAt).toLocaleString()}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
