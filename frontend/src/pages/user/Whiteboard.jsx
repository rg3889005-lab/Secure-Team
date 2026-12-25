import { useState, useRef, useEffect, useCallback } from 'react';
import { PenTool, Square, Minus, Undo2, Trash2, Save, Download, Plus } from 'lucide-react';
import { whiteboardService } from '../../services';
import toast from 'react-hot-toast';

export default function Whiteboard() {
  const canvasRef = useRef(null);
  const [boards, setBoards] = useState([]);
  const [activeBoard, setActiveBoard] = useState(null);
  const [tool, setTool] = useState('pen'); // pen | rect | line
  const [color, setColor] = useState('#6366f1');
  const [elements, setElements] = useState([]);
  const [drawing, setDrawing] = useState(null);

  const loadBoards = useCallback(async () => {
    try {
      const res = await whiteboardService.getWhiteboards();
      const list = res.data?.data || [];
      setBoards(list);
      if (list.length > 0 && !activeBoard) {
        setActiveBoard(list[0]);
        setElements(Array.isArray(list[0].elements) ? list[0].elements : []);
      }
    } catch {}
  }, [activeBoard]);

  useEffect(() => {
    loadBoards();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const drawEl = (el) => {
      ctx.strokeStyle = el.color || '#6366f1';
      ctx.lineWidth = el.width || 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (el.type === 'pen' && el.points?.length > 1) {
        ctx.beginPath();
        ctx.moveTo(el.points[0].x, el.points[0].y);
        for (let i = 1; i < el.points.length; i++) ctx.lineTo(el.points[i].x, el.points[i].y);
        ctx.stroke();
      } else if (el.type === 'rect') {
        ctx.strokeRect(el.x, el.y, el.w, el.h);
      } else if (el.type === 'line') {
        ctx.beginPath();
        ctx.moveTo(el.x1, el.y1);
        ctx.lineTo(el.x2, el.y2);
        ctx.stroke();
      }
    };
    elements.forEach(drawEl);
    if (drawing) drawEl(drawing);
  }, [elements, drawing]);

  const getPos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvasRef.current.width,
      y: ((clientY - rect.top) / rect.height) * canvasRef.current.height,
    };
  };

  const onStart = (e) => {
    const pos = getPos(e);
    if (tool === 'pen') setDrawing({ type: 'pen', color, width: 3, points: [pos] });
    else if (tool === 'rect') setDrawing({ type: 'rect', color, width: 3, x: pos.x, y: pos.y, w: 0, h: 0 });
    else if (tool === 'line') setDrawing({ type: 'line', color, width: 3, x1: pos.x, y1: pos.y, x2: pos.x, y2: pos.y });
  };

  const onMove = (e) => {
    if (!drawing) return;
    const pos = getPos(e);
    if (drawing.type === 'pen') setDrawing({ ...drawing, points: [...drawing.points, pos] });
    else if (drawing.type === 'rect') setDrawing({ ...drawing, w: pos.x - drawing.x, h: pos.y - drawing.y });
    else if (drawing.type === 'line') setDrawing({ ...drawing, x2: pos.x, y2: pos.y });
  };

  const onEnd = () => {
    if (!drawing) return;
    setElements((prev) => [...prev, drawing]);
    setDrawing(null);
  };

  const handleNewBoard = async () => {
    const title = window.prompt('Whiteboard title:', 'Architecture Sketch');
    if (!title) return;
    try {
      const res = await whiteboardService.createWhiteboard({ title, elements: [] });
      const b = res.data?.data;
      setBoards((prev) => [b, ...prev]);
      setActiveBoard(b);
      setElements([]);
      toast.success('Whiteboard created.');
    } catch {
      toast.error('Failed to create whiteboard.');
    }
  };

  const handleSave = async () => {
    if (!activeBoard) {
      await handleNewBoard();
      return;
    }
    try {
      await whiteboardService.updateWhiteboard(activeBoard._id, { elements });
      toast.success('Whiteboard saved!');
    } catch {
      toast.error('Failed to save whiteboard.');
    }
  };

  const handleExportPng = () => {
    const url = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(activeBoard?.title || 'whiteboard').replace(/[^a-z0-9-_]+/gi, '_')}.png`;
    a.click();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 1200, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text)', margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
            <PenTool size={24} color="var(--primary)" /> Collaborative Whiteboard
          </h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '4px 0 0' }}>
            Touch & desktop canvas with freehand, shapes, lines, undo, MongoDB persistence & PNG export
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select
            value={activeBoard?._id || ''}
            onChange={(e) => {
              const found = boards.find((b) => b._id === e.target.value);
              setActiveBoard(found || null);
              setElements(found?.elements || []);
            }}
            style={{ padding: '8px 10px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text)', fontSize: '0.85rem' }}
          >
            <option value="">Unsaved Canvas</option>
            {boards.map((b) => <option key={b._id} value={b._id}>{b.title}</option>)}
          </select>
          <button onClick={handleNewBoard} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '8px 12px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text)', cursor: 'pointer', fontSize: '0.82rem' }}><Plus size={14} /> New</button>
          <button onClick={handleSave} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '8px 12px', background: 'var(--primary)', border: 'none', borderRadius: 'var(--radius)', color: '#fff', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600 }}><Save size={14} /> Save</button>
          <button onClick={handleExportPng} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '8px 12px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--text)', cursor: 'pointer', fontSize: '0.82rem' }}><Download size={14} /> PNG</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: 10, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
        {[{ id: 'pen', icon: PenTool, label: 'Pen' }, { id: 'rect', icon: Square, label: 'Box' }, { id: 'line', icon: Minus, label: 'Line' }].map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => setTool(t.id)} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '7px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: tool === t.id ? 'var(--primary-light)' : 'transparent', color: tool === t.id ? 'var(--primary)' : 'var(--text)', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>
              <Icon size={14} /> {t.label}
            </button>
          );
        })}
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ width: 34, height: 34, border: 'none', background: 'transparent', cursor: 'pointer' }} />
        <button onClick={() => setElements((prev) => prev.slice(0, -1))} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '7px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', cursor: 'pointer', fontSize: '0.8rem' }}><Undo2 size={14} /> Undo</button>
        <button onClick={() => setElements([])} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '7px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'transparent', color: 'var(--danger)', cursor: 'pointer', fontSize: '0.8rem' }}><Trash2 size={14} /> Clear</button>
      </div>

      <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', overflow: 'hidden', touchAction: 'none' }}>
        <canvas
          ref={canvasRef}
          width={1000}
          height={520}
          style={{ width: '100%', height: 'auto', display: 'block', cursor: 'crosshair' }}
          onMouseDown={onStart}
          onMouseMove={onMove}
          onMouseUp={onEnd}
          onMouseLeave={onEnd}
          onTouchStart={onStart}
          onTouchMove={onMove}
          onTouchEnd={onEnd}
        />
      </div>
    </div>
  );
}
