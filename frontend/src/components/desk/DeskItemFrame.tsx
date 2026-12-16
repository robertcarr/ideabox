import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import UnfoldLessIcon from '@mui/icons-material/UnfoldLess';
import UnfoldMoreIcon from '@mui/icons-material/UnfoldMore';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import { Box, Button, ButtonBase, IconButton, InputBase, Menu, MenuItem, Stack, Tooltip, Typography, type SvgIconProps } from '@mui/material';
import { useRef, useState, type ComponentType, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useGridSnap } from '../../hooks/deskGrid';
import { clampToDesk, placeOnDesk } from '../../hooks/useDesk';
import { canFileIntoFolder, canGoInCollection, deskDropTargetAt, type DeskDropTarget } from '../../lib/deskDrop';
import { MAX_ITEM_NAME } from '../../lib/labels';
import type { DeskItem, ID } from '../../lib/types';
import { widthOf } from '../../plugins/registry';
import type { MenuAction } from '../../plugins/types';
import { desk, ITEM_ACCENTS, itemAccents, radii, type ItemAccent } from '../../theme/tokens';

export const MOVE_HELP_ID = 'desk-move-help';
export const RESIZE_HELP_ID = 'desk-resize-help';

/** An entry in the item's ⋯ menu. */
export type FrameAction = MenuAction;

export interface DeskItemFrameProps {
  item: DeskItem;
  /** Short name used in labels, e.g. "Sticky note: Check who already sells this". */
  label: string;
  /** Word shown on the item's handle, e.g. "Note". Stickies and images show none. */
  kindLabel?: string;
  /** A palette path for the item's background, e.g. "sticky.yellow". */
  background?: string;
  /** Show a border and rounded corners (cards) or not (stickies, photos). */
  card?: boolean;
  extraActions?: FrameAction[];
  /** Extra buttons on the handle bar, before the menu (e.g. the assistant button). */
  handleExtras?: ReactNode;
  onMove: (id: ID, x: number, y: number) => void;
  onActivate: (id: ID) => void;
  onRemove: (id: ID) => void;
  onKeep: (id: ID) => void;
  onDiscard: (id: ID) => void;
  /** While dragging: the desk folder or file folder under the pointer (or null). */
  onDropHover?: (target: DeskDropTarget | null) => void;
  /** Released over a desk folder or file folder: put the item in it instead of moving it. */
  onDropInto?: (id: ID, target: DeskDropTarget) => void;
  /** Overrides the kind's usual width (e.g. an open desk folder). */
  width?: number;
  /** No background, border or shadow: for icon-like items such as a closed desk folder. */
  flat?: boolean;
  /**
   * Rolling up: when `onToggleCollapsed` is given the item can be rolled up into a slim strip.
   * While `collapsed`, the handle shows the kind's icon and name (`title` when the kind has no
   * handle label), and `children` should be the item's essentials rather than its editor.
   */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** When given, the ⋯ menu offers "Color…" to group and highlight the item. */
  onPickAccent?: (accent: ItemAccent | undefined) => void;
  /** Resizing: a new width, or undefined to go back to the kind's own. Omit for kinds that do not resize. */
  onResize?: (width: number | undefined) => void;
  /** The item's own name (its title, or the name given here); shown in the title bar in place of the kind. */
  name?: string;
  /** Renaming from the title bar (click the name) and the ⋯ menu. */
  onRename?: (name: string) => void;
  icon?: ComponentType<SvgIconProps>;
  title?: string;
  children: ReactNode;
}

/** The name in the title bar: click (or Enter) to edit in place; Enter or leaving saves, Escape cancels. */
function NameInBar({
  name,
  placeholder,
  label,
  editing,
  setEditing,
  onRename,
}: {
  name: string;
  placeholder: string;
  label: string;
  editing: boolean;
  setEditing: (on: boolean) => void;
  onRename?: (name: string) => void;
}) {
  const [draft, setDraft] = useState(name);
  const done = useRef(false);
  if (editing && onRename) {
    const finish = (save: boolean) => {
      if (done.current) return;
      done.current = true;
      if (save && draft.trim() !== name) onRename(draft);
      setEditing(false);
    };
    return (
      <InputBase
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => {
          done.current = false;
          e.target.select();
        }}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            finish(true);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            finish(false);
          }
        }}
        placeholder={placeholder}
        slotProps={{ input: { 'aria-label': `Name for ${label}`, maxLength: MAX_ITEM_NAME } }}
        sx={{ flex: 1, minWidth: 0, typography: 'body2', fontWeight: 600, px: 0.75, bgcolor: 'background.paper', borderRadius: 1, outline: 2, outlineColor: 'primary.main' }}
      />
    );
  }
  const text = (
    // Up to two lines, so names stay readable on narrow cards.
    <Typography
      variant="body2"
      lang="en"
      sx={{
        fontWeight: 600,
        color: name ? 'text.primary' : 'text.secondary',
        textAlign: 'left',
        overflow: 'hidden',
        ...(name
          ? {
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              // Wrap at spaces; a word too long for the bar is hyphenated where the browser can.
              hyphens: 'auto',
              overflowWrap: 'break-word',
            }
          : // The placeholder (the kind's name) stays on one line: "Remind…", never "Reminde / r".
            { whiteSpace: 'nowrap', textOverflow: 'ellipsis' }),
      }}
    >
      {name || placeholder}
    </Typography>
  );
  if (!onRename) return <Box sx={{ flex: 1, minWidth: 0 }}>{text}</Box>;
  return (
    <Tooltip title="Click to rename" placement="top" enterDelay={600}>
      <ButtonBase
        aria-label={`Rename ${label}`}
        onClick={() => {
          setDraft(name);
          setEditing(true);
        }}
        sx={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', px: 0.5, py: 0.25, borderRadius: 1, '&:hover, &.Mui-focusVisible': { bgcolor: 'action.hover' } }}
      >
        {text}
      </ButtonBase>
    </Tooltip>
  );
}

/**
 * Positions one item on the desk and gives it a handle.
 *
 * The handle is a real button: drag it with a pointer, or focus it and use the
 * arrow keys (Shift for bigger steps). Delete or Backspace removes the item.
 * Pending assistant suggestions get a dashed outline and Keep/Discard buttons.
 */
export function DeskItemFrame({
  item,
  label,
  kindLabel,
  background = 'background.paper',
  card = true,
  extraActions = [],
  handleExtras,
  onMove,
  onActivate,
  onRemove,
  onKeep,
  onDiscard,
  onDropHover,
  onDropInto,
  width,
  flat = false,
  collapsed = false,
  onToggleCollapsed,
  onPickAccent,
  onResize,
  name = '',
  onRename,
  icon: Icon,
  title,
  children,
}: DeskItemFrameProps) {
  const savedWidth = width ?? widthOf(item);
  const [resizing, setResizing] = useState<number | null>(null);
  const [renaming, setRenaming] = useState(false);
  const renameAfterMenu = useRef(false);
  const resizeStart = useRef<{ px: number; w: number } | null>(null);
  const fullWidth = resizing ?? savedWidth;
  const shownWidth = collapsed ? Math.min(fullWidth, desk.collapsedMaxWidth) : fullWidth;
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [colorAnchor, setColorAnchor] = useState<HTMLElement | null>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  // Suggestions keep their own dashed look until someone keeps them.
  const accent = item.accent && !item.pending && itemAccents[item.accent] ? item.accent : undefined;

  const snap = useGridSnap();
  // Items saved before the toolbar gutter existed are shown clear of the toolbar too.
  const resting = clampToDesk(item, item.x, item.y);
  const x = drag?.x ?? resting.x;
  const y = drag?.y ?? resting.y;

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { px: e.clientX, py: e.clientY, x: resting.x, y: resting.y };
  };
  const droppable = Boolean(onDropInto) && (canFileIntoFolder(item) || canGoInCollection(item));
  const dropTarget = useRef<DeskDropTarget | null>(null);
  const sameTarget = (a: DeskDropTarget | null, b: DeskDropTarget | null) => JSON.stringify(a) === JSON.stringify(b);

  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const s = start.current;
    if (!s) return;
    setDrag(placeOnDesk(item, s.x + e.clientX - s.px, s.y + e.clientY - s.py, snap));
    if (droppable) {
      const t = deskDropTargetAt(e.clientX, e.clientY, item);
      if (!sameTarget(t, dropTarget.current)) {
        dropTarget.current = t;
        onDropHover?.(t);
      }
    }
  };
  const onPointerUp = () => {
    const target = dropTarget.current;
    if (drag && target && onDropInto) onDropInto(item.id, target);
    else if (drag) onMove(item.id, drag.x, drag.y);
    if (target) onDropHover?.(null);
    dropTarget.current = null;
    start.current = null;
    setDrag(null);
  };

  /** A width within limits, on the grid when snapping, and not past the desk's right edge. */
  const fitWidth = (w: number) => {
    const stepped = snap ? Math.round(w / desk.dotSpacing) * desk.dotSpacing : Math.round(w);
    return Math.max(desk.itemMinWidth, Math.min(stepped, desk.itemMaxWidth, desk.width - resting.x));
  };
  const onResizeDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeStart.current = { px: e.clientX, w: savedWidth };
  };
  const onResizeMove = (e: PointerEvent<HTMLButtonElement>) => {
    const s = resizeStart.current;
    if (s) setResizing(fitWidth(s.w + e.clientX - s.px));
  };
  const onResizeUp = () => {
    if (resizing !== null && resizing !== savedWidth) onResize?.(resizing);
    resizeStart.current = null;
    setResizing(null);
  };
  const onResizeKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = (snap ? desk.dotSpacing : desk.resizeStep) * (e.shiftKey ? 4 : 1);
    const by: Record<string, number> = { ArrowRight: step, ArrowLeft: -step };
    if (by[e.key] !== undefined) {
      e.preventDefault();
      const w = fitWidth(savedWidth + by[e.key]);
      if (w !== savedWidth) onResize?.(w);
    } else if (e.key === 'Home' && item.width !== undefined) {
      e.preventDefault();
      onResize?.(undefined);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    // With the grid on, each press moves one grid square (four with Shift).
    const step = snap ? desk.dotSpacing * (e.shiftKey ? 4 : 1) : e.shiftKey ? desk.keyboardBigStep : desk.keyboardStep;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (delta[e.key]) {
      e.preventDefault();
      const to = placeOnDesk(item, resting.x + delta[e.key][0], resting.y + delta[e.key][1], snap);
      onMove(item.id, to.x, to.y);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onRemove(item.id);
    }
  };

  const actions: FrameAction[] = [
    ...extraActions,
    ...(onPickAccent ? [{ label: 'Color…', onSelect: () => setColorAnchor(moreButton.current) }] : []),
    ...(onResize && item.width !== undefined && !collapsed ? [{ label: 'Reset width', onSelect: () => onResize(undefined) }] : []),
    // Opened once the menu has closed: closing it returns focus to ⋯, which would end the editing at once.
    ...(onRename ? [{ label: 'Rename…', onSelect: () => (renameAfterMenu.current = true) }] : []),
    { label: 'Delete', onSelect: () => onRemove(item.id) },
  ];
  // The color's name goes with it, so grouping never depends on seeing the color.
  const shownLabel = accent ? `${label} (${itemAccents[accent].name})` : label;

  return (
    <Box
      component="article"
      aria-label={item.pending ? `Suggestion. ${label}` : shownLabel}
      data-item-id={item.id}
      onPointerDownCapture={() => onActivate(item.id)}
      sx={{
        position: 'absolute',
        left: x,
        top: y,
        width: shownWidth,
        zIndex: drag ? desk.layers.dragging : item.z,
        transform: `rotate(${drag ? 0 : item.rotation}deg)`,
        bgcolor: item.pending ? 'desk.suggestion' : flat ? 'transparent' : background,
        border: item.pending || accent ? 2 : card && !flat ? 1 : 0,
        borderStyle: item.pending ? 'dashed' : 'solid',
        borderColor: item.pending ? 'primary.main' : accent ? `accent.${accent}.line` : 'desk.line',
        borderRadius: card || item.pending || (accent && flat) ? `${radii.md}px` : 0,
        boxShadow: drag ? 6 : card || flat ? 0 : 1,
        transition: drag ? 'none' : 'box-shadow 120ms',
        '&:focus-within': { boxShadow: 4 },
      }}
    >
      {item.pending && (
        <Stack spacing={1} sx={{ px: 2, pt: 1.5 }}>
          <Typography variant="label" color="primary.dark">
            Suggested by assistant
          </Typography>
          {item.reason && (
            <Typography variant="body2" color="text.secondary">
              {item.reason}
            </Typography>
          )}
          <Stack direction="row" spacing={1}>
            <Button variant="contained" size="small" onClick={() => onKeep(item.id)}>
              Keep
            </Button>
            <Button variant="outlined" size="small" color="inherit" onClick={() => onDiscard(item.id)}>
              Discard
            </Button>
          </Stack>
        </Stack>
      )}

      <Stack
        direction="row"
        data-tour="card-header"
        sx={{
          alignItems: 'center',
          px: 0.5,
          color: 'text.secondary',
          ...(accent && {
            bgcolor: `accent.${accent}.bar`,
            color: 'text.primary',
            borderTopLeftRadius: card || flat ? `${radii.md - 2}px` : 0,
            borderTopRightRadius: card || flat ? `${radii.md - 2}px` : 0,
          }),
        }}
      >
        <IconButton
          aria-label={`Move ${label}`}
          aria-describedby={MOVE_HELP_ID}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
          size="small"
          sx={{ cursor: drag ? 'grabbing' : 'grab', touchAction: 'none', color: 'inherit' }}
        >
          <DragIndicatorIcon fontSize="small" />
        </IconButton>
        {kindLabel || renaming || name ? (
          // The item's name (or, until it has one, its kind), with the kind's icon so the kind stays clear.
          <Stack direction="row" spacing={0.75} sx={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
            {Icon && <Icon fontSize="small" aria-hidden="true" />}
            <NameInBar
              name={name}
              placeholder={kindLabel ?? title ?? ''}
              label={label}
              editing={renaming}
              setEditing={setRenaming}
              onRename={collapsed && !renaming ? undefined : onRename}
            />
          </Stack>
        ) : collapsed ? (
          <Stack direction="row" spacing={0.75} sx={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
            {Icon && <Icon fontSize="small" aria-hidden="true" />}
            <Typography variant="label" noWrap>
              {title}
            </Typography>
          </Stack>
        ) : (
          <Box sx={{ flex: 1 }} />
        )}
        {handleExtras}
        {onToggleCollapsed && (
          <Tooltip title={collapsed ? 'Expand' : 'Roll up'}>
            <IconButton
              aria-label={`${collapsed ? 'Expand' : 'Roll up'} ${label}`}
              aria-expanded={!collapsed}
              onClick={onToggleCollapsed}
              size="small"
              sx={{ color: 'inherit' }}
            >
              {collapsed ? <UnfoldMoreIcon fontSize="small" /> : <UnfoldLessIcon fontSize="small" />}
            </IconButton>
          </Tooltip>
        )}
        <IconButton
          ref={moreButton}
          aria-label={`More actions for ${label}`}
          aria-haspopup="menu"
          onClick={(e) => setMenuAnchor(e.currentTarget)}
          size="small"
          sx={{ color: 'inherit' }}
        >
          <MoreHorizIcon fontSize="small" />
        </IconButton>
        <Menu
          anchorEl={menuAnchor}
          open={Boolean(menuAnchor)}
          onClose={() => setMenuAnchor(null)}
          slotProps={{
            transition: {
              onExited: () => {
                if (!renameAfterMenu.current) return;
                renameAfterMenu.current = false;
                setRenaming(true);
              },
            },
          }}
        >
          {actions.map((a) => (
            <MenuItem
              key={a.label}
              onClick={() => {
                setMenuAnchor(null);
                a.onSelect();
              }}
            >
              {a.label}
            </MenuItem>
          ))}
        </Menu>
        {onPickAccent && (
          <Menu
            anchorEl={colorAnchor}
            open={Boolean(colorAnchor)}
            onClose={() => setColorAnchor(null)}
            slotProps={{ list: { 'aria-label': `Color for ${label}` } }}
          >
            {[undefined, ...ITEM_ACCENTS].map((a) => (
              <MenuItem
                key={a ?? 'none'}
                role="menuitemradio"
                aria-checked={a === accent}
                selected={a === accent}
                onClick={() => {
                  setColorAnchor(null);
                  onPickAccent(a);
                }}
                sx={{ gap: 1.5 }}
              >
                <Box
                  aria-hidden="true"
                  sx={{
                    width: 18,
                    height: 18,
                    borderRadius: '50%',
                    border: 2,
                    borderColor: a ? `accent.${a}.line` : 'desk.line',
                    bgcolor: a ? `accent.${a}.bar` : 'background.paper',
                  }}
                />
                {a ? itemAccents[a].name : 'No color'}
              </MenuItem>
            ))}
          </Menu>
        )}
      </Stack>

      <Box sx={{ px: 2, pb: collapsed ? 1.5 : 2 }}>{children}</Box>

      {onResize && !collapsed && (
        <Tooltip title="Drag to resize" placement="right">
          <Box
            component="button"
            type="button"
            aria-label={`Resize ${label}`}
            aria-describedby={RESIZE_HELP_ID}
            onPointerDown={onResizeDown}
            onPointerMove={onResizeMove}
            onPointerUp={onResizeUp}
            onPointerCancel={onResizeUp}
            onKeyDown={onResizeKey}
            sx={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              right: -6,
              width: 12,
              p: 0,
              border: 0,
              bgcolor: 'transparent',
              cursor: 'ew-resize',
              touchAction: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              // A grip shows while hovering, resizing or focused from the keyboard.
              '&::after': {
                content: '""',
                width: 4,
                height: 36,
                borderRadius: 2,
                bgcolor: 'primary.main',
                opacity: resizing !== null ? 1 : 0,
                transition: 'opacity 120ms',
              },
              '&:hover::after, &:focus-visible::after': { opacity: 0.8 },
              '&:focus-visible': { outline: 2, outlineColor: 'primary.main', outlineOffset: -2, borderRadius: 1 },
            }}
          />
        </Tooltip>
      )}
    </Box>
  );
}
