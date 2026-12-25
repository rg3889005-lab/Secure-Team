import { useState, useEffect } from 'react';
import { Sparkles, Send, AlertCircle, Loader2, ShieldCheck } from 'lucide-react';
import { aiService, projectService } from '../../services';
import toast from 'react-hot-toast';

export default function AICopilot() {
  const [status, setStatus] = useState(null);
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [history, setHistory] = useState([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    aiService.getStatus().then((res) => setStatus(res.data?.data)).catch(() => setStatus({ configured: false }));
    projectService.getMyProjects().then((res) => setProjects(res.data?.data || res.data?.projects || [])).catch(() => {});
  }, []);

  const handleAsk = async (e) => {
    e.preventDefault();
    if (!prompt.trim() || sending) return;
    const question = prompt.trim();
    setSending(true);
    try {
      const res = await aiService.chat({ prompt: question, projectId: projectId || undefined });
      setHistory((prev) => [...prev, { question, ...res.data.data }]);
      setPrompt('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'AI Copilot request failed.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 960, margin: '0 auto' }}>
      <div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text)', margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
          <Sparkles size={26} color="#f59e0b" /> Secure-Team AI Copilot
        </h1>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', margin: '4px 0 0' }}>
          Permission-grounded assistant with prompt-injection defense — only accesses authorized project context
        </p>
      </div>

      {status && !status.configured && (
        <div style={{
          padding: 18, borderRadius: 'var(--radius-lg)',
          border: '1px solid rgba(245, 158, 11, 0.4)',
          background: 'rgba(245, 158, 11, 0.08)',
          display: 'flex', gap: 12, alignItems: 'flex-start',
          fontSize: '0.875rem', color: 'var(--text)',
        }}>
          <AlertCircle size={20} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>AI Provider Not Configured</strong>
            <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
              {status.message} Supported providers: Google Gemini (<code>GEMINI_API_KEY</code>), OpenAI (<code>OPENAI_API_KEY</code>), or local Ollama (<code>OLLAMA_URL</code>). No fake responses are generated.
            </p>
          </div>
        </div>
      )}

      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)' }}>Context Scope:</label>
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)', fontSize: '0.85rem' }}
          >
            <option value="">All My Authorized Projects & Tasks</option>
            {projects.map((p) => (
              <option key={p._id} value={p._id}>{p.name}</option>
            ))}
          </select>
          <span style={{ marginLeft: 'auto', fontSize: '0.75rem', color: 'var(--success)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <ShieldCheck size={14} /> RBAC Scoped
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minHeight: 200 }}>
          {history.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              Ask for a project summary, deadline risk analysis, or task breakdown grounded in your authorized workspace data.
            </div>
          ) : (
            history.map((item, idx) => (
              <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ alignSelf: 'flex-end', background: 'var(--primary)', color: '#fff', padding: '10px 14px', borderRadius: 'var(--radius)', maxWidth: '85%', fontSize: '0.875rem' }}>
                  {item.question}
                </div>
                <div style={{ alignSelf: 'flex-start', background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text)', padding: '12px 14px', borderRadius: 'var(--radius)', maxWidth: '90%', fontSize: '0.875rem', whiteSpace: 'pre-wrap' }}>
                  {item.answer}
                  <div style={{ marginTop: 8, fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    Model: {item.provider} / {item.model} · Sources: {item.sources?.length || 0} · {item.disclaimer}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleAsk} style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            placeholder="Summarize my active projects and flag overdue risks..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={!status?.configured || sending}
            style={{ flex: 1, minWidth: 0, padding: '11px 14px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)', fontSize: '0.9rem' }}
          />
          <button
            type="submit"
            disabled={!status?.configured || sending || !prompt.trim()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '11px 18px', background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', fontWeight: 600, cursor: status?.configured ? 'pointer' : 'not-allowed', opacity: status?.configured ? 1 : 0.6 }}
          >
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Ask
          </button>
        </form>
      </div>
    </div>
  );
}
