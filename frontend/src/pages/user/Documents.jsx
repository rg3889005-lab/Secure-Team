import { useState, useEffect, useCallback } from 'react';
import { FileText, Plus, Save, History, Download, Trash2, Loader2, RotateCcw } from 'lucide-react';
import { documentService, projectService } from '../../services';
import toast from 'react-hot-toast';

export default function Documents() {
  const [docs, setDocs] = useState([]);
  const [projects, setProjects] = useState([]);
  const [activeDoc, setActiveDoc] = useState(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [folder, setFolder] = useState('General');
  const [projectId, setProjectId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showVersions, setShowVersions] = useState(false);

  const loadDocs = useCallback(async () => {
    try {
      setLoading(true);
      const res = await documentService.getDocuments();
      setDocs(res.data?.data || []);
    } catch {
      toast.error('Failed to load documents.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocs();
    projectService.getMyProjects().then((r) => setProjects(r.data?.data || r.data?.projects || [])).catch(() => {});
  }, [loadDocs]);

  const openDoc = async (docId) => {
    try {
      const res = await documentService.getDocument(docId);
      const d = res.data?.data;
      setActiveDoc(d);
      setTitle(d.title);
      setContent(d.content || '');
      setFolder(d.folder || 'General');
      setProjectId(d.project?._id || d.project || '');
    } catch {
      toast.error('Failed to open document.');
    }
  };

  const handleCreate = async () => {
    try {
      const res = await documentService.createDocument({
        title: 'Untitled Document',
        content: '# New Document\n\nStart writing here...',
        folder: 'General',
        projectId: projectId || null,
      });
      const created = res.data?.data;
      toast.success('Document created.');
      await loadDocs();
      if (created?._id) openDoc(created._id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create document.');
    }
  };

  const handleSave = async () => {
    if (!activeDoc) return;
    setSaving(true);
    try {
      const res = await documentService.updateDocument(activeDoc._id, { title, content, folder });
      setActiveDoc(res.data?.data);
      toast.success(`Saved (v${res.data?.data?.version || 1})`);
      loadDocs();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save document.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestore = async (versionNum) => {
    if (!activeDoc) return;
    try {
      const res = await documentService.restoreVersion(activeDoc._id, versionNum);
      const d = res.data?.data;
      setActiveDoc(d);
      setTitle(d.title);
      setContent(d.content);
      toast.success(`Restored version v${versionNum}.`);
    } catch {
      toast.error('Failed to restore version.');
    }
  };

  const handleExportMd = () => {
    if (!activeDoc) return;
    const blob = new Blob([`# ${title}\n\n${content}`], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^a-z0-9-_]+/gi, '_') || 'document'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (docId) => {
    if (!window.confirm('Archive this document?')) return;
    try {
      await documentService.deleteDocument(docId);
      if (activeDoc?._id === docId) setActiveDoc(null);
      toast.success('Document archived.');
      loadDocs();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Only the author can delete this document.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 1320, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text)', margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
            <FileText size={26} color="var(--primary)" /> Documents
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', margin: '4px 0 0' }}>
            Markdown workspace docs with automatic version history, restore, and project-level access control
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} style={{ padding: '8px 12px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)', fontSize: '0.85rem' }}>
            <option value="">Private (Personal)</option>
            {projects.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
          </select>
          <button onClick={handleCreate} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 16px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', fontWeight: 600, cursor: 'pointer', minHeight: 42 }}>
            <Plus size={16} /> New Doc
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 16 }}>
        {/* Document List */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 14, maxHeight: 580, overflowY: 'auto' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}><Loader2 size={22} className="animate-spin" /></div>
          ) : docs.length === 0 ? (
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', padding: 12 }}>No documents yet. Click &quot;New Doc&quot; to create one.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {docs.map((d) => (
                <div
                  key={d._id}
                  onClick={() => openDoc(d._id)}
                  style={{
                    padding: '10px 12px', borderRadius: 'var(--radius)', cursor: 'pointer',
                    background: activeDoc?._id === d._id ? 'var(--primary-light)' : 'var(--bg-input)',
                    border: `1px solid ${activeDoc?._id === d._id ? 'var(--primary)' : 'var(--border)'}`,
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.title}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{d.folder} · v{d.version || 1}</div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); handleDelete(d._id); }}
                    style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: 4 }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Editor */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 18, gridColumn: 'span 2', display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          {!activeDoc ? (
            <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              Select a document or create a new one to start writing.
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  style={{ flex: 1, minWidth: 200, padding: '8px 12px', fontSize: '1.1rem', fontWeight: 700, borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)' }}
                />
                <input
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                  placeholder="Folder"
                  style={{ width: 120, padding: '8px 10px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)', fontSize: '0.82rem' }}
                />
                <button onClick={handleSave} disabled={saving} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '8px 14px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', fontWeight: 600, cursor: 'pointer', fontSize: '0.82rem' }}>
                  <Save size={14} /> {saving ? 'Saving...' : 'Save'}
                </button>
                <button onClick={() => setShowVersions((v) => !v)} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '8px 12px', background: 'var(--bg-input)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', cursor: 'pointer', fontSize: '0.82rem' }}>
                  <History size={14} /> v{activeDoc.version || 1}
                </button>
                <button onClick={handleExportMd} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '8px 12px', background: 'var(--bg-input)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', cursor: 'pointer', fontSize: '0.82rem' }}>
                  <Download size={14} /> .md
                </button>
              </div>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={18}
                placeholder="Write Markdown notes, specs, meeting minutes..."
                style={{ width: '100%', boxSizing: 'border-box', padding: 14, borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)', fontFamily: 'monospace', fontSize: '0.88rem', lineHeight: 1.55, resize: 'vertical' }}
              />
              {showVersions && (
                <div style={{ padding: 12, borderRadius: 'var(--radius)', background: 'var(--bg-input)', border: '1px solid var(--border)' }}>
                  <strong style={{ fontSize: '0.82rem', color: 'var(--text)' }}>Version History</strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8, maxHeight: 180, overflowY: 'auto' }}>
                    {(activeDoc.versions || []).slice().reverse().map((v) => (
                      <div key={v.version} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        <span>v{v.version} — {v.title} ({new Date(v.savedAt).toLocaleString()})</span>
                        <button onClick={() => handleRestore(v.version)} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 8px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--primary)', cursor: 'pointer', fontSize: '0.72rem' }}>
                          <RotateCcw size={11} /> Restore
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
