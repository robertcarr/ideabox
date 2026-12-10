import EraserIcon from '@mui/icons-material/AutoFixNormalOutlined';
import BoxIcon from '@mui/icons-material/CropSquare';
import ClearIcon from '@mui/icons-material/DeleteSweepOutlined';
import PenIcon from '@mui/icons-material/Gesture';
import LineIcon from '@mui/icons-material/HorizontalRule';
import SelectIcon from '@mui/icons-material/NearMeOutlined';
import ArrowIcon from '@mui/icons-material/NorthEast';
import OvalIcon from '@mui/icons-material/RadioButtonUnchecked';
import RedoIcon from '@mui/icons-material/Redo';
import TextIcon from '@mui/icons-material/TextFields';
import UndoIcon from '@mui/icons-material/Undo';
import { Box, Divider, IconButton, InputBase, Stack, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';
import { useId, useRef, useState, type ComponentType, type KeyboardEvent, type PointerEvent } from 'react';
import { visuallyHidden } from '../../theme/a11y';
import type { ItemBodyProps } from '../types';
import {
  COLOR_ORDER,
  LIMITS,
  SKETCH_COLORS,
  arrowHead,
  bounds,
  boxFrom,
  clamp,
  describeShapes,
  fitsInItem,
  hasText,
  moved,
  newShapeId,
  penPath,
  shapeName,
  simplify,
  sketchTokens as T,
  sketchWords,
} from './shapes';
import type { SketchColor, SketchShape } from './types';
import './types';

export type Tool = 'select' | 'pen' | 'box' | 'oval' | 'line' | 'arrow' | 'text' | 'eraser';

const TOOLS: {
  value: Tool;
  label: string;
  key: string;
  icon: ComponentType<{ fontSize?: 'small' }>;
  hint: string;
}[] = [
  {
    value: 'select',
    label: 'Select and move',
    key: 'V',
    icon: SelectIcon,
    hint: 'Drag a shape to move it. Double-click a box or text to write in it. Delete removes the selected shape.',
  },
  { value: 'pen', label: 'Pen', key: 'P', icon: PenIcon, hint: 'Draw freely.' },
  {
    value: 'box',
    label: 'Box',
    key: 'B',
    icon: BoxIcon,
    hint: 'Drag to draw a box, or click to drop one. Double-click it with Select to label it.',
  },
  {
    value: 'oval',
    label: 'Oval',
    key: 'O',
    icon: OvalIcon,
    hint: 'Drag to draw an oval, or click to drop one.',
  },
  {
    value: 'line',
    label: 'Line',
    key: 'L',
    icon: LineIcon,
    hint: 'Drag to draw a line.',
  },
  {
    value: 'arrow',
    label: 'Arrow',
    key: 'A',
    icon: ArrowIcon,
    hint: 'Drag from where the arrow starts to where it points.',
  },
  {
    value: 'text',
    label: 'Text',
    key: 'T',
    icon: TextIcon,
    hint: 'Click where the text should go, type, then press Enter.',
  },
  {
    value: 'eraser',
    label: 'Eraser',
    key: 'E',
    icon: EraserIcon,
    hint: 'Click or drag across shapes to remove them.',
  },
];

const HISTORY = 50;
const NUDGE = 5;
const DEFAULT_BOX = { w: 120, h: 64 };

type Gesture = { mode: 'draw'; x: number; y: number } | { mode: 'move'; id: string; x: number; y: number } | { mode: 'erase' };

/** Where text is being typed: a new text, an existing text, or a box's label. */
type Editing = {
  id: string | null;
  x: number;
  y: number;
  value: string;
  centered: boolean;
};

const strokeProps = (color: SketchColor) => ({
  stroke: SKETCH_COLORS[color]?.hex,
  strokeWidth: T.stroke,
  fill: 'none',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  pointerEvents: 'none' as const,
});
/** A wide, invisible stroke that makes thin lines easy to click. */
const hitProps = {
  stroke: 'transparent',
  strokeWidth: 14,
  fill: 'none',
  pointerEvents: 'stroke' as const,
};

function ShapeView({ s, hidden }: { s: SketchShape; hidden?: boolean }) {
  const ink = SKETCH_COLORS[s.color]?.hex;
  const font = {
    fontFamily: 'inherit',
    fill: ink,
    style: { userSelect: 'none' as const },
  };
  let body;
  switch (s.type) {
    case 'pen': {
      const d = penPath(s.points);
      body = (
        <>
          <path d={d} {...hitProps} />
          <path d={d} {...strokeProps(s.color)} />
        </>
      );
      break;
    }
    case 'line':
    case 'arrow':
      body = (
        <>
          <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} {...hitProps} />
          <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} {...strokeProps(s.color)} />
          {s.type === 'arrow' && <path d={arrowHead(s)} {...strokeProps(s.color)} />}
        </>
      );
      break;
    case 'box':
    case 'oval': {
      const outline =
        s.type === 'box'
          ? (p: object) => <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={6} {...p} />
          : (p: object) => <ellipse cx={s.x + s.w / 2} cy={s.y + s.h / 2} rx={s.w / 2} ry={s.h / 2} {...p} />;
      body = (
        <>
          {outline(hitProps)}
          {outline(strokeProps(s.color))}
          {s.text?.trim() && (
            <text x={s.x + s.w / 2} y={s.y + s.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={T.labelSize} pointerEvents="all" {...font}>
              {s.text.trim()}
            </text>
          )}
        </>
      );
      break;
    }
    case 'text': {
      const b = bounds(s);
      body = (
        <>
          <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="transparent" pointerEvents="all" />
          <text x={s.x} y={s.y} dominantBaseline="hanging" fontSize={T.fontSize} pointerEvents="none" {...font}>
            {s.text}
          </text>
        </>
      );
      break;
    }
  }
  return (
    <g data-shape-id={s.id} opacity={hidden ? 0.25 : 1}>
      {body}
    </g>
  );
}

function SelectionOutline({ s }: { s: SketchShape }) {
  const b = bounds(s);
  const pad = 6;
  return (
    <rect
      x={b.x - pad}
      y={b.y - pad}
      width={b.w + pad * 2}
      height={b.h + pad * 2}
      rx={4}
      fill="none"
      stroke={T.selection}
      strokeWidth={1.5}
      strokeDasharray="5 4"
      pointerEvents="none"
    />
  );
}

/** Which shape, if any, an element belongs to. */
const shapeIdOf = (el: EventTarget | Element | null) => (el instanceof Element ? el.closest('[data-shape-id]')?.getAttribute('data-shape-id') : null) ?? null;

/** A place to draw: freehand lines, boxes, ovals, lines, arrows and text, for simple diagrams. */
export function SketchBody({ item, onChange }: ItemBodyProps<'sketch'>) {
  const shapes = item.shapes ?? [];
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState<SketchColor>('ink');
  const [draft, setDraft] = useState<SketchShape | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [offset, setOffset] = useState<{
    id: string;
    dx: number;
    dy: number;
  } | null>(null);
  const [erasing, setErasing] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Editing | null>(null);
  const [past, setPast] = useState<SketchShape[][]>([]);
  const [future, setFuture] = useState<SketchShape[][]>([]);
  const [notice, setNotice] = useState('');
  const svgRef = useRef<SVGSVGElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const editDone = useRef<Editing | null>(null);
  const hintId = useId();
  const keysId = useId();
  const { w: W, h: H } = T.view;

  const selected = shapes.find((s) => s.id === selectedId) ?? null;
  const full = shapes.length >= LIMITS.shapes;

  const commit = (next: SketchShape[], debounce = false) => {
    setPast((p) => [...p.slice(-(HISTORY - 1)), shapes]);
    setFuture([]);
    onChange({ shapes: next }, debounce ? { debounce: true } : undefined);
  };
  const sayFull = () => setNotice('This sketch is full. Start another sketch for more, or erase something here.');
  const add = (shape: SketchShape) => {
    const next = [...shapes, shape];
    if (full || !fitsInItem(next)) {
      sayFull();
      return false;
    }
    commit(next);
    return true;
  };
  const undo = () => {
    if (!past.length) return;
    setFuture((f) => [shapes, ...f]);
    onChange({ shapes: past[past.length - 1] });
    setPast((p) => p.slice(0, -1));
    setSelectedId(null);
  };
  const redo = () => {
    if (!future.length) return;
    setPast((p) => [...p, shapes]);
    onChange({ shapes: future[0] });
    setFuture((f) => f.slice(1));
    setSelectedId(null);
  };
  const remove = (ids: Set<string>) => {
    if (!ids.size) return;
    commit(shapes.filter((s) => !ids.has(s.id)));
    if (selectedId && ids.has(selectedId)) setSelectedId(null);
  };
  const pickColor = (c: SketchColor) => {
    setColor(c);
    if (selected && selected.color !== c) commit(shapes.map((s) => (s.id === selected.id ? { ...s, color: c } : s)));
  };
  const pickTool = (t: Tool) => {
    setTool(t);
    if (t !== 'select') setSelectedId(null);
    setNotice('');
  };

  // ---- Text ---------------------------------------------------------------------------

  const startEdit = (target: SketchShape | null, at?: { x: number; y: number }) => {
    if (target && hasText(target)) {
      const centered = target.type !== 'text';
      setEditing({
        id: target.id,
        x: centered ? target.x + (target as { w: number }).w / 2 : target.x,
        y: centered ? target.y + (target as { h: number }).h / 2 : target.y,
        value: target.text ?? '',
        centered,
      });
      setSelectedId(target.id);
    } else if (at) {
      if (full) return sayFull();
      setEditing({ id: null, x: at.x, y: at.y, value: '', centered: false });
    }
  };
  const finishEdit = () => {
    // Enter saves, and the field's blur as it closes must not save again.
    if (!editing || editDone.current === editing) return;
    editDone.current = editing;
    const text = editing.value.trim();
    setEditing(null);
    if (editing.id === null) {
      if (text)
        add({
          id: newShapeId(),
          type: 'text',
          color,
          x: editing.x,
          y: editing.y,
          text,
        });
    } else {
      const target = shapes.find((s) => s.id === editing.id);
      if (!target || (target as { text?: string }).text === text) return;
      if (target.type === 'text' && !text) remove(new Set([target.id]));
      else commit(shapes.map((s) => (s.id === target.id ? ({ ...s, text: text || undefined } as SketchShape) : s)));
    }
    svgRef.current?.focus();
  };

  // ---- Pointer ------------------------------------------------------------------------

  const toCanvas = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const ctm = typeof DOMPoint !== 'undefined' ? svg.getScreenCTM?.() : null;
    let x: number;
    let y: number;
    if (ctm) {
      // Accounts for the item's rotation and the desk's scroll.
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
      ({ x, y } = p);
    } else {
      const r = svg.getBoundingClientRect();
      x = (e.clientX - r.left) * (r.width ? W / r.width : 1);
      y = (e.clientY - r.top) * (r.height ? H / r.height : 1);
    }
    return { x: clamp(x, 0, W), y: clamp(y, 0, H) };
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (editing) {
      e.preventDefault();
      finishEdit();
      return;
    }
    svgRef.current?.focus({ preventScroll: true });
    setNotice('');
    const p = toCanvas(e);
    const hitId = shapeIdOf(e.target);
    const hit = hitId ? (shapes.find((s) => s.id === hitId) ?? null) : null;

    if (tool === 'select') {
      setSelectedId(hit?.id ?? null);
      if (!hit) return;
      gesture.current = { mode: 'move', id: hit.id, x: p.x, y: p.y };
    } else if (tool === 'eraser') {
      gesture.current = { mode: 'erase' };
      setErasing(new Set(hit ? [hit.id] : []));
    } else if (tool === 'text') {
      e.preventDefault(); // keep the focus for the text field
      startEdit(hit && hasText(hit) ? hit : null, p);
      return;
    } else {
      if (full) return sayFull();
      gesture.current = { mode: 'draw', x: p.x, y: p.y };
      const base = { id: newShapeId(), color };
      setDraft(
        tool === 'pen'
          ? { ...base, type: 'pen', points: [p.x, p.y] }
          : tool === 'line' || tool === 'arrow'
            ? { ...base, type: tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y }
            : { ...base, type: tool, x: p.x, y: p.y, w: 0, h: 0 },
      );
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    if (!g) return;
    const p = toCanvas(e);
    if (g.mode === 'move') setOffset({ id: g.id, dx: p.x - g.x, dy: p.y - g.y });
    else if (g.mode === 'erase') {
      const id = shapeIdOf(document.elementFromPoint?.(e.clientX, e.clientY) ?? e.target);
      if (id && !erasing.has(id)) setErasing((s) => new Set(s).add(id));
    } else if (draft) {
      if (draft.type === 'pen') {
        if (draft.points.length < LIMITS.points * 2) setDraft({ ...draft, points: [...draft.points, p.x, p.y] });
      } else if (draft.type === 'line' || draft.type === 'arrow') setDraft({ ...draft, x2: p.x, y2: p.y });
      else if (draft.type === 'box' || draft.type === 'oval') setDraft({ ...draft, ...boxFrom(g.x, g.y, p.x, p.y) });
    }
  };

  const onPointerUp = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.mode === 'move') {
      if (offset && (offset.dx || offset.dy)) commit(shapes.map((s) => (s.id === g.id ? moved(s, offset.dx, offset.dy) : s)));
      setOffset(null);
    } else if (g.mode === 'erase') {
      remove(erasing);
      setErasing(new Set());
    } else if (draft) {
      setDraft(null);
      if (draft.type === 'pen') add({ ...draft, points: simplify(draft.points) });
      else if (draft.type === 'line' || draft.type === 'arrow') {
        if (Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) >= 6) add(draft);
      } else if (draft.type === 'box' || draft.type === 'oval') {
        // A click drops a standard-size shape centered where it was clicked.
        const tiny = draft.w < 8 && draft.h < 8;
        add(
          tiny
            ? {
                ...draft,
                x: clamp(g.x - DEFAULT_BOX.w / 2, 0, W - DEFAULT_BOX.w),
                y: clamp(g.y - DEFAULT_BOX.h / 2, 0, H - DEFAULT_BOX.h),
                ...DEFAULT_BOX,
              }
            : draft,
        );
      }
    }
  };

  const onDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (tool !== 'select') return;
    // The canvas captured the pointer, so the event names the canvas: look at what is under the pointer.
    const under = document.elementFromPoint?.(e.clientX, e.clientY) ?? e.target;
    const hit = shapes.find((s) => s.id === (shapeIdOf(under) ?? shapeIdOf(e.target)));
    if (hit && hasText(hit)) startEdit(hit);
  };

  // ---- Keyboard -----------------------------------------------------------------------

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const handled = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (mod && key === 'z') return (handled(), e.shiftKey ? redo() : undo());
    if (mod && key === 'y') return (handled(), redo());
    if (mod) return;
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    if (selected && arrows[e.key]) {
      handled();
      const step = e.shiftKey ? NUDGE * 4 : NUDGE;
      return commit(
        shapes.map((s) => (s.id === selected.id ? moved(s, arrows[e.key][0] * step, arrows[e.key][1] * step) : s)),
        true,
      );
    }
    if (selected && (e.key === 'Delete' || e.key === 'Backspace')) return (handled(), remove(new Set([selected.id])));
    if (e.key === 'Escape' && selected) return (handled(), setSelectedId(null));
    if (e.key === 'Enter') {
      handled();
      if (selected && hasText(selected)) return startEdit(selected);
      const c = { x: W / 2, y: H / 2 };
      const base = { id: newShapeId(), color };
      if (tool === 'text') return startEdit(null, c);
      const shape: SketchShape | null =
        tool === 'box' || tool === 'oval'
          ? {
              ...base,
              type: tool,
              x: c.x - DEFAULT_BOX.w / 2,
              y: c.y - DEFAULT_BOX.h / 2,
              ...DEFAULT_BOX,
            }
          : tool === 'line' || tool === 'arrow'
            ? {
                ...base,
                type: tool,
                x1: c.x - 60,
                y1: c.y,
                x2: c.x + 60,
                y2: c.y,
              }
            : null;
      if (shape && add(shape)) {
        setTool('select');
        setSelectedId(shape.id);
      }
      return;
    }
    if (e.key === 'n' || e.key === 'N') {
      // Step through the shapes, so they can be selected without a pointer.
      if (!shapes.length) return;
      handled();
      const at = shapes.findIndex((s) => s.id === selectedId);
      const next = e.shiftKey ? (at <= 0 ? shapes.length - 1 : at - 1) : (at + 1) % shapes.length;
      setTool('select');
      return setSelectedId(shapes[next].id);
    }
    const byKey = TOOLS.find((t) => t.key.toLowerCase() === key);
    if (byKey && !e.altKey) return (handled(), pickTool(byKey.value));
  };

  // ---- Render -------------------------------------------------------------------------

  const summary = describeShapes(shapes);
  const words = sketchWords(shapes);
  const canvasLabel = `Drawing canvas: ${summary || (words.length ? 'text only' : 'empty')}${words.length ? `. Words: ${words.join(', ')}` : ''}`;
  const cursor = tool === 'select' ? 'default' : tool === 'text' ? 'text' : tool === 'eraser' ? 'cell' : 'crosshair';
  const shown = shapes.map((s) => (offset?.id === s.id ? moved(s, offset.dx, offset.dy) : s));
  const outlined = selected ? (shown.find((s) => s.id === selected.id) ?? selected) : null;
  const toolHint = TOOLS.find((t) => t.value === tool)!.hint;

  return (
    <Stack spacing={1}>
      <InputBase
        value={item.title}
        onChange={(e) => onChange({ title: e.target.value.slice(0, LIMITS.title) }, { debounce: true })}
        placeholder="What is this sketch?"
        slotProps={{ input: { 'aria-label': 'Sketch title' } }}
        sx={{ typography: 'h3', width: '100%', '& input': { p: 0 } }}
      />

      <Stack direction="row" spacing={0.75} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <ToggleButtonGroup exclusive size="small" value={tool} onChange={(_, t: Tool | null) => t && pickTool(t)} aria-label="Drawing tool">
          {TOOLS.map(({ value, label, key, icon: Icon }) => (
            <Tooltip key={value} title={`${label} (${key})`}>
              <ToggleButton value={value} aria-label={label} sx={{ px: 0.5 }}>
                <Icon fontSize="small" />
              </ToggleButton>
            </Tooltip>
          ))}
        </ToggleButtonGroup>
        <ToggleButtonGroup exclusive size="small" value={color} onChange={(_, c: SketchColor | null) => c && pickColor(c)} aria-label="Ink color">
          {COLOR_ORDER.map((c) => (
            <Tooltip key={c} title={SKETCH_COLORS[c].name}>
              <ToggleButton value={c} aria-label={SKETCH_COLORS[c].name} sx={{ px: 0.5 }}>
                <Box
                  aria-hidden="true"
                  sx={{
                    width: 18,
                    height: 18,
                    borderRadius: '50%',
                    bgcolor: SKETCH_COLORS[c].hex,
                  }}
                />
              </ToggleButton>
            </Tooltip>
          ))}
        </ToggleButtonGroup>
        <Divider orientation="vertical" flexItem />
        <Tooltip title="Undo (Ctrl+Z)">
          <span>
            <IconButton size="small" aria-label="Undo" onClick={undo} disabled={!past.length}>
              <UndoIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Redo (Ctrl+Shift+Z)">
          <span>
            <IconButton size="small" aria-label="Redo" onClick={redo} disabled={!future.length}>
              <RedoIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Clear the sketch (you can undo it)">
          <span>
            <IconButton
              size="small"
              aria-label="Clear the sketch"
              onClick={() => {
                commit([]);
                setSelectedId(null);
              }}
              disabled={!shapes.length}
            >
              <ClearIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
      </Stack>

      <Box sx={{ position: 'relative' }}>
        <Box
          component="svg"
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          role="application"
          aria-roledescription="drawing canvas"
          aria-label={canvasLabel}
          aria-describedby={`${hintId} ${keysId}`}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={onDoubleClick}
          onKeyDown={onKeyDown}
          sx={{
            display: 'block',
            width: '100%',
            height: 'auto',
            aspectRatio: `${W} / ${H}`,
            bgcolor: '#FFFFFF',
            backgroundImage: `radial-gradient(${T.dot} 1px, transparent 1.2px)`,
            backgroundSize: '20px 20px',
            border: 1,
            borderColor: 'desk.line',
            borderRadius: 1,
            cursor,
            touchAction: 'none',
            userSelect: 'none',
            '&:focus-visible': {
              outline: 2,
              outlineColor: 'primary.main',
              outlineOffset: 2,
            },
          }}
        >
          <g aria-hidden="true">
            {shown.map((s) => (
              <ShapeView key={s.id} s={s} hidden={erasing.has(s.id)} />
            ))}
            {draft && <ShapeView s={draft} />}
            {outlined && tool === 'select' && <SelectionOutline s={outlined} />}
          </g>
        </Box>

        {editing && (
          <InputBase
            autoFocus
            value={editing.value}
            onChange={(e) =>
              setEditing({
                ...editing,
                value: e.target.value.slice(0, editing.centered ? LIMITS.label : LIMITS.text),
              })
            }
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                finishEdit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setEditing(null);
                svgRef.current?.focus();
              }
            }}
            onBlur={finishEdit}
            placeholder={editing.centered ? 'Label' : 'Type here'}
            slotProps={{
              input: {
                'aria-label': editing.centered ? 'Shape label' : 'Text on the sketch',
              },
            }}
            sx={{
              position: 'absolute',
              left: `${(editing.x / W) * 100}%`,
              top: `${(editing.y / H) * 100}%`,
              transform: editing.centered ? 'translate(-50%, -50%)' : 'translateY(-4px)',
              minWidth: 140,
              maxWidth: '60%',
              px: 0.75,
              bgcolor: 'background.paper',
              border: 1,
              borderColor: 'primary.main',
              borderRadius: 1,
              boxShadow: 2,
              typography: 'body1',
              color: SKETCH_COLORS[color].hex,
            }}
          />
        )}
      </Box>

      <Typography id={hintId} variant="caption" color="text.secondary" sx={{ minHeight: '1.5em' }}>
        {notice || toolHint}
      </Typography>
      <Box id={keysId} sx={visuallyHidden}>
        Keys: letters pick a tool (V select, P pen, B box, O oval, L line, A arrow, T text, E eraser). Enter adds the current shape in the middle. N selects the
        next shape. Arrow keys move the selected shape, Enter writes in it, Delete removes it. Ctrl+Z undoes.
      </Box>
      <Box role="status" sx={visuallyHidden}>
        {selected ? `Selected: ${shapeName(selected)}` : ''}
      </Box>
    </Stack>
  );
}
