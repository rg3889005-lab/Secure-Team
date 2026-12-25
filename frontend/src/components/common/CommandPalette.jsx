import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, FolderKanban, CheckSquare, Users, FileText, MessageSquare, X, Loader2 } from 'lucide-react';
import { searchService } from '../../services';

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const runSearch = useCallback(async (q) => {
    if (q.trim().length < 2) {
      setResults(null);
      return;
    }
    setLoading(true);
    try {
      const res = await searchService.globalSearch(q.trim());
      setResults(res.data?.data || null);
    } catch {
      setResults(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => runSearch(query), 250);
    return () => clearTimeout(timer);
  }, [query, runSearch]);

  const go = (path) => {
    setOpen(false);
    setQuery('');
    setResults(null);
    navigate(path);
  };

  if (!open) return null;

  return (
    <div
      onClick={() => setOpen(false)}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '12vh', zIndex: 999,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(620px, calc(100vw - 24px))', background: 'var(--bg-card)', border: '1px solid var(--border)',
          borderRadius: 'var(--radius-xl)', boxShadow: 'var(--shadow-lg)', overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
          <Search size={18} color="var(--text-muted)" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects, tasks, members, files, messages... (Esc to close)"
            style={{ flex: 1, border: 'none', background: 'transparent', outline: 'none', color: 'var(--text)', fontSize: '0.95rem' }}
          />
          {loading ? <Loader2 size={16} className="animate-spin" color="var(--primary)" /> : (
            <button onClick={() => setOpen(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={18} /></button>
          )}
        </div>
        <div style={{ maxHeight: 380, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!results ? (
            <div style={{ padding: 12, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Type at least 2 characters to search across your authorized workspace resources.
            </div>
          ) : (
            <>
              {results.projects?.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-light)', padding: '0 8px 4px', textTransform: 'uppercase' }}>Projects</div>
                  {results.projects.map((p) => (
                    <button key={p._id} onClick={() => go(`/projects/${p._id}`)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', background: 'transparent', border: 'none', color: 'var(--text)', cursor: 'pointer', textAlign: 'left', borderRadius: 6 }}>
                      <FolderKanban size={15} color="var(--primary)" /> {p.name}
                    </button>
                  ))}
                </div>
              )}
              {results.tasks?.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-light)', padding: '0 8px 4px', textTransform: 'uppercase' }}>Tasks</div>
                  {results.tasks.map((t) => (
                    <button key={t._id} onClick={() => go(t.project?._id ? `/projects/${t.project._id}` : '/tasks')} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', background: 'transparent', border: 'none', color: 'var(--text)', cursor: 'pointer', textAlign: 'left', borderRadius: 6 }}>
                      <CheckSquare size={15} color="#10b981" /> {t.title}
                    </button>
                  ))}
                </div>
              )}
              {results.users?.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-light)', padding: '0 8px 4px', textTransform: 'uppercase' }}>Members</div>
                  {results.users.map((u) => (
                    <button key={u._id} onClick={() => go(`/messages?userId=${u._id}`)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', background: 'transparent', border: 'none', color: 'var(--text)', cursor: 'pointer', textAlign: 'left', borderRadius: 6 }}>
                      <Users size={15} color="#a855f7" /> {u.name} ({u.email})
                    </button>
                  ))}
                </div>
              )}
              {results.files?.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-light)', padding: '0 8px 4px', textTransform: 'uppercase' }}>Files</div>
                  {results.files.map((f) => (
                    <button key={f._id} onClick={() => go('/files')} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', background: 'transparent', border: 'none', color: 'var(--text)', cursor: 'pointer', textAlign: 'left', borderRadius: 6 }}>
                      <FileText size={15} color="#f59e0b" /> {f.originalName}
                    </button>
                  ))}
                </div>
              )}
              {results.messages?.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-light)', padding: '0 8px 4px', textTransform: 'uppercase' }}>Messages</div>
                  {results.messages.map((m) => (
                    <button key={m._id} onClick={() => go(`/projects/${m.project?._id || m.project}`)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', background: 'transparent', border: 'none', color: 'var(--text)', cursor: 'pointer', textAlign: 'left', borderRadius: 6 }}>
                      <MessageSquare size={15} color="#06b6d4" /> <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.content}</span>
                    </button>
                  ))}
                </div>
              )}
              {!results.projects?.length && !results.tasks?.length && !results.users?.length && !results.files?.length && !results.messages?.length && (
                <div style={{ padding: 12, fontSize: '0.85rem', color: 'var(--text-muted)' }}>No matching authorized records found.</div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
