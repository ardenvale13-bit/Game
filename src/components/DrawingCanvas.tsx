import { useRef, useEffect, useState, useCallback } from 'react';
import useGameStore from '../store/gameStore';
import type { DrawCommand } from '../store/gameStore';

const BRUSH_SIZES = [2, 5, 10, 18, 28, 40];

const COLOR_PRESETS = [
  '#000000', '#FFFFFF', '#808080', '#4B3621',
  '#EF4444', '#FF6B6B', '#F97316', '#EAB308',
  '#22C55E', '#15803D', '#3B82F6', '#1D4ED8',
  '#8B5CF6', '#EC4899', '#F472B6', '#78716C',
];

interface DrawingCanvasProps {
  onDrawBroadcast?: (cmd: DrawCommand) => void;
  onClearBroadcast?: () => void;
  onSnapshotBroadcast?: (commands: DrawCommand[]) => void;
}

export default function DrawingCanvas({ onDrawBroadcast, onClearBroadcast, onSnapshotBroadcast }: DrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const drawing = useRef(false);
  const [currentColor, setCurrentColor] = useState('#000000');
  const [brushSize, setBrushSize] = useState(10);
  const [tool, setTool] = useState<'brush' | 'eraser' | 'fill'>('brush');
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);

  // Replay state for non-drawers
  const replayLastPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastRenderedRef = useRef(0);

  // Undo/Redo stacks
  const [undoStack, setUndoStack] = useState<DrawCommand[][]>([]);
  const [redoStack, setRedoStack] = useState<DrawCommand[][]>([]);
  const maxHistorySize = 50;

  const waiting = useGameStore(s => s.phase === 'word-selection' && !s.isCurrentPlayerDrawing());
  const canDraw = useGameStore(s => s.phase === 'drawing' && s.isCurrentPlayerDrawing());
  const [layout, setLayout] = useState(0);
  const canvasRevision = useGameStore(s => s.canvasRevision);
  const drawCommands = useGameStore(s => canDraw ? null : s.drawCommands);
  const { addDrawCommand, clearCanvas } = useGameStore.getState();
  // Get canvas display dimensions
  const getCanvasRect = () => containerRef.current?.getBoundingClientRect() || null;

  // Flood fill algorithm
  const floodFill = useCallback((startX: number, startY: number, fillColor: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const x = Math.floor(startX * dpr);
    const y = Math.floor(startY * dpr);

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    const width = canvas.width;
    const height = canvas.height;

    // Convert hex to RGB
    const hex = fillColor.replace('#', '');
    const fillR = parseInt(hex.substring(0, 2), 16);
    const fillG = parseInt(hex.substring(2, 4), 16);
    const fillB = parseInt(hex.substring(4, 6), 16);

    // Get target color at click position
    const startIdx = (y * width + x) * 4;
    const targetR = data[startIdx];
    const targetG = data[startIdx + 1];
    const targetB = data[startIdx + 2];
    const targetA = data[startIdx + 3];

    // Don't fill if clicking on same color
    if (targetR === fillR && targetG === fillG && targetB === fillB) return;

    const colorMatch = (idx: number) => {
      return Math.abs(data[idx] - targetR) < 10 &&
             Math.abs(data[idx + 1] - targetG) < 10 &&
             Math.abs(data[idx + 2] - targetB) < 10 &&
             Math.abs(data[idx + 3] - targetA) < 10;
    };

    const setPixel = (idx: number) => {
      data[idx] = fillR;
      data[idx + 1] = fillG;
      data[idx + 2] = fillB;
      data[idx + 3] = 255;
    };

    if (x < 0 || y < 0 || x >= width || y >= height) return;
    // Mark on enqueue so each pixel takes at most one slot in the work list.
    const stack = new Uint32Array(width * height);
    const visited = new Uint8Array(width * height);
    let count = 0;
    const enqueue = (pixel: number) => {
      if (visited[pixel] || !colorMatch(pixel * 4)) return;
      visited[pixel] = 1;
      stack[count++] = pixel;
    };
    enqueue(y * width + x);
    while (count) {
      const pixel = stack[--count];
      setPixel(pixel * 4);
      const column = pixel % width;
      if (column > 0) enqueue(pixel - 1);
      if (column + 1 < width) enqueue(pixel + 1);
      if (pixel >= width) enqueue(pixel - width);
      if (pixel + width < visited.length) enqueue(pixel + width);
    }

    ctx.putImageData(imageData, 0, 0);
  }, []);

  // Redraw from normalized history on undo, redo, reconnect or turn reset.
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.save();
      ctx.resetTransform();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
    lastRenderedRef.current = 0;
    replayLastPosRef.current = null;
    drawing.current = false;
    lastPosRef.current = null;
  }, [canvasRevision, layout]);

  // --- REPLAY: render incoming draw commands for non-drawers ---
  useEffect(() => {
    const commands = drawCommands ?? useGameStore.getState().drawCommands;

    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    if (commands.length <= lastRenderedRef.current) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = container.getBoundingClientRect();

    for (let i = lastRenderedRef.current; i < commands.length; i++) {
      const cmd = commands[i];

      if (cmd.type === 'clear') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, rect.width, rect.height);
        replayLastPosRef.current = null;
      } else if (cmd.type === 'start') {
        if (cmd.size === 0 && cmd.color) {
          // Fill command — denormalize coords
          floodFill((cmd.x ?? 0) * rect.width, (cmd.y ?? 0) * rect.height, cmd.color);
        } else {
          // Start a stroke — denormalize coords
          const x = (cmd.x ?? 0) * rect.width;
          const y = (cmd.y ?? 0) * rect.height;
          replayLastPosRef.current = { x, y };

          ctx.strokeStyle = cmd.color || '#000000';
          ctx.lineWidth = cmd.size || 10;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          // Draw dot at start
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
      } else if (cmd.type === 'draw') {
        if (replayLastPosRef.current) {
          const x = (cmd.x ?? 0) * rect.width;
          const y = (cmd.y ?? 0) * rect.height;
          ctx.beginPath();
          ctx.moveTo(replayLastPosRef.current.x, replayLastPosRef.current.y);
          ctx.lineTo(x, y);
          ctx.stroke();
          replayLastPosRef.current = { x, y };
        }
      } else if (cmd.type === 'end') {
        replayLastPosRef.current = null;
      }
    }

    lastRenderedRef.current = commands.length;
  }, [drawCommands, canvasRevision, layout, floodFill]);

  // Save current canvas state to undo stack
  // Store immutable stroke histories instead of fifty full-resolution bitmaps.
  const saveToHistory = () => {
    const commands = useGameStore.getState().drawCommands;
    setUndoStack(prev => [...prev.slice(1 - maxHistorySize), commands]);
    setRedoStack([]);
  };

  const restore = useCallback((commands: DrawCommand[]) => {
    useGameStore.getState().setDrawCommands(commands);
    onSnapshotBroadcast?.(commands);
  }, [onSnapshotBroadcast]);

  const handleUndo = useCallback(() => {
    if (!canDraw || !undoStack.length) return;
    const current = useGameStore.getState().drawCommands;
    setRedoStack(prev => [...prev, current]);
    setUndoStack(prev => prev.slice(0, -1));
    restore(undoStack[undoStack.length - 1]);
  }, [canDraw, undoStack, restore]);

  const handleRedo = useCallback(() => {
    if (!canDraw || !redoStack.length) return;
    const current = useGameStore.getState().drawCommands;
    setUndoStack(prev => [...prev, current]);
    setRedoStack(prev => prev.slice(0, -1));
    restore(redoStack[redoStack.length - 1]);
  }, [canDraw, redoStack, restore]);

  // Keyboard shortcuts for undo/redo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!canDraw) return;

      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canDraw, handleUndo, handleRedo]);

  // Resizing clears the bitmap. Replay the same normalized history on every device.
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const width = Math.round(rect.width * dpr);
      const height = Math.round(rect.height * dpr);
      if (!width || !height || (canvas.width === width && canvas.height === height)) return;
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d')?.scale(dpr, dpr);
      setLayout(value => value + 1);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    window.addEventListener('resize', resize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);

  const getPosition = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  // Draw on canvas (local drawing for the drawer)
  const draw = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.strokeStyle = tool === 'eraser' ? '#FFFFFF' : currentColor;
    ctx.lineWidth = tool === 'eraser' ? brushSize * 2 : brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  };

  // Drawing handlers
  const handleStart = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDraw || !e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    const pos = getPosition(e);


    const rect = getCanvasRect();

    if (!rect?.width || !rect.height) return;
    saveToHistory();
    const color = tool === 'eraser' ? '#FFFFFF' : currentColor;
    const size = tool === 'fill' ? 0 : tool === 'eraser' ? brushSize * 2 : brushSize;
    if (tool === 'fill') {
      floodFill(pos.x, pos.y, color);
    } else {
      drawing.current = true;
      lastPosRef.current = pos;
      draw(pos, pos);
    }
    const command: DrawCommand = { type: 'start', x: pos.x / rect.width, y: pos.y / rect.height, color, size };
    addDrawCommand(command);
    onDrawBroadcast?.(command);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!e.isPrimary || !canDraw || !drawing.current || !lastPosRef.current) return;
    e.preventDefault();
    const pos = getPosition(e);
    const rect = getCanvasRect();
    if (!rect?.width || !rect.height) return;
    draw(lastPosRef.current, pos);
    const command: DrawCommand = { type: 'draw', x: pos.x / rect.width, y: pos.y / rect.height };
    addDrawCommand(command);
    onDrawBroadcast?.(command);
    lastPosRef.current = pos;
  };

  const handleEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!e.isPrimary || !drawing.current || !canDraw) return;
    drawing.current = false;
    lastPosRef.current = null;
    addDrawCommand({ type: 'end' });
    onDrawBroadcast?.({ type: 'end' });
  };

  const handleClear = () => {
    if (!canDraw) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    saveToHistory();

    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, rect.width, rect.height);
    }

    clearCanvas();
    onClearBroadcast?.();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, minHeight: 0, overflow: 'hidden' }}>
      {/* Canvas */}
      <div
        ref={containerRef}
        className="canvas-container"
        style={{
          flex: 1,
          minHeight: 0,
          cursor: canDraw
            ? tool === 'eraser' ? 'cell'
            : tool === 'fill' ? 'pointer'
            : 'crosshair'
            : 'default',
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handleStart}
          onPointerMove={handleMove}
          onPointerUp={handleEnd}
          onPointerCancel={handleEnd}
          onLostPointerCapture={handleEnd}
          style={{ touchAction: 'none', width: '100%', height: '100%', display: 'block' }}
        />

        {waiting && (
          <div style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(10, 10, 20, 0.85)',
            borderRadius: 'var(--radius-lg)',
          }}>
            <div style={{ textAlign: 'center', color: 'white' }}>
              <img src="/palette-icon.png" alt="" style={{ width: '64px', height: '64px', marginBottom: '16px' }} />
              <div style={{ fontSize: '1.2rem', fontWeight: 600 }}>
                Waiting for word selection...
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Tools - Only show for drawer */}
      {canDraw && (
        <div className="tools-bar" style={{ flexWrap: 'wrap', gap: '8px', alignItems: 'center', flexShrink: 0 }}>
          {/* Undo / Redo */}
          <div style={{ display: 'flex', gap: '4px' }}>
            <button
              className="tool-btn"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Undo (Ctrl+Z)"
              style={{ opacity: undoStack.length === 0 ? 0.4 : 1 }}
            >
              <img src="/undo.png" alt="Undo" style={{ width: '20px', height: '20px' }} />
            </button>
            <button
              className="tool-btn"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo (Ctrl+Y)"
              style={{ opacity: redoStack.length === 0 ? 0.4 : 1 }}
            >
              <img src="/redo.png" alt="Redo" style={{ width: '20px', height: '20px' }} />
            </button>
          </div>

          <div style={{ width: '1px', height: '32px', background: 'rgba(0, 240, 255, 0.2)' }} />

          {/* Tool selection */}
          <div style={{ display: 'flex', gap: '4px' }}>
            <button
              className={`tool-btn ${tool === 'brush' ? 'active' : ''}`}
              onClick={() => setTool('brush')}
              title="Pencil"
              style={{ padding: '6px' }}
            >
              <img src="/pencil.png" alt="Pencil" style={{ width: '48px', height: '48px' }} />
            </button>
            <button
              className={`tool-btn ${tool === 'eraser' ? 'active' : ''}`}
              onClick={() => setTool('eraser')}
              title="Eraser"
              style={{ padding: '6px' }}
            >
              <img src="/eraser.png" alt="Eraser" style={{ width: '48px', height: '48px' }} />
            </button>
            <button
              className={`tool-btn ${tool === 'fill' ? 'active' : ''}`}
              onClick={() => setTool('fill')}
              title="Fill"
              style={{ padding: '6px' }}
            >
              <img src="/bucket.png" alt="Fill" style={{ width: '48px', height: '48px' }} />
            </button>
          </div>

          <div style={{ width: '1px', height: '32px', background: 'rgba(0, 240, 255, 0.2)' }} />

          {/* Color picker */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label
              style={{
                position: 'relative',
                width: '42px',
                height: '42px',
                borderRadius: '8px',
                overflow: 'hidden',
                cursor: 'pointer',
                border: '3px solid rgba(255,255,255,0.3)',
                boxShadow: tool === 'brush' ? `0 0 12px ${currentColor}` : 'none',
              }}
            >
              <input
                type="color"
                value={currentColor}
                onChange={(e) => {
                  setCurrentColor(e.target.value);
                  setTool('brush');
                }}
                style={{
                  position: 'absolute',
                  width: '150%',
                  height: '150%',
                  top: '-25%',
                  left: '-25%',
                  cursor: 'pointer',
                  border: 'none',
                }}
              />
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  background: currentColor,
                  pointerEvents: 'none',
                }}
              />
            </label>

            {/* Quick color presets */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: '3px', maxWidth: '220px' }}>
              {COLOR_PRESETS.map((color) => (
                <button
                  key={color}
                  style={{
                    backgroundColor: color,
                    border: currentColor === color && tool === 'brush'
                      ? '3px solid white'
                      : color === '#FFFFFF'
                        ? '2px solid #444'
                        : '2px solid transparent',
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    boxShadow: currentColor === color && tool === 'brush'
                      ? '0 0 8px rgba(255,255,255,0.6)'
                      : 'none',
                  }}
                  onClick={() => {
                    setCurrentColor(color);
                    setTool('brush');
                  }}
                  title={color}
                />
              ))}
            </div>
          </div>

          <div style={{ width: '1px', height: '32px', background: 'rgba(0, 240, 255, 0.2)' }} />

          {/* Brush sizes */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {BRUSH_SIZES.map((size) => (
              <button
                key={size}
                className={`tool-btn ${brushSize === size ? 'active' : ''}`}
                style={{
                  width: '36px',
                  height: '36px',
                  padding: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                onClick={() => setBrushSize(size)}
                title={`${size}px`}
              >
                <div
                  style={{
                    width: `${Math.min(size, 24)}px`,
                    height: `${Math.min(size, 24)}px`,
                    borderRadius: '50%',
                    backgroundColor: brushSize === size ? 'var(--accent-primary)' : 'var(--text-primary)',
                  }}
                />
              </button>
            ))}
          </div>

          <div style={{ width: '1px', height: '32px', background: 'rgba(0, 240, 255, 0.2)' }} />

          {/* Clear button */}
          <button
            className="tool-btn"
            onClick={handleClear}
            title="Clear canvas"
            style={{ background: 'var(--accent-secondary)' }}
          >
            🗑️
          </button>
        </div>
      )}
    </div>
  );
}
