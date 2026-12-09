import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import UnfoldLessIcon from '@mui/icons-material/UnfoldLess';
import UnfoldMoreIcon from '@mui/icons-material/UnfoldMore';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import { Box, Button, IconButton, Menu, MenuItem, Stack, Tooltip, Typography, type SvgIconProps } from '@mui/material';
import { useRef, useState, type ComponentType, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { canFileIntoFolder, canGoInCollection, deskDropTargetAt, type DeskDropTarget } from '../../lib/deskDrop';
import type { DeskItem, ID } from '../../lib/types';
import { widthOf } from '../../plugins/registry';
import type { MenuAction } from '../../plugins/types';
import { desk, radii } from '../../theme/tokens';

export const MOVE_HELP_ID = 'desk-move-help';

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
  icon?: ComponentType<SvgIconProps>;
  title?: string;
  children: ReactNode;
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
  icon: Icon,
  title,
  children,
}: DeskItemFrameProps) {
  const fullWidth = width ?? widthOf(item);
  const shownWidth = collapsed ? Math.min(fullWidth, desk.collapsedMaxWidth) : fullWidth;
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);

  const x = drag?.x ?? item.x;
  const y = drag?.y ?? item.y;

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { px: e.clientX, py: e.clientY, x: item.x, y: item.y };
  };
  const droppable = Boolean(onDropInto) && (canFileIntoFolder(item) || canGoInCollection(item));
  const dropTarget = useRef<DeskDropTarget | null>(null);
  const sameTarget = (a: DeskDropTarget | null, b: DeskDropTarget | null) => JSON.stringify(a) === JSON.stringify(b);

  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const s = start.current;
    if (!s) return;
    setDrag({ x: s.x + e.clientX - s.px, y: s.y + e.clientY - s.py });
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

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? desk.keyboardBigStep : desk.keyboardStep;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (delta[e.key]) {
      e.preventDefault();
      onMove(item.id, item.x + delta[e.key][0], item.y + delta[e.key][1]);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onRemove(item.id);
    }
  };

  const actions: FrameAction[] = [...extraActions, { label: 'Delete', onSelect: () => onRemove(item.id) }];

  return (
    <Box
      component="article"
      aria-label={item.pending ? `Suggestion. ${label}` : label}
      data-item-id={item.id}
      onPointerDownCapture={() => onActivate(item.id)}
      sx={{
        position: 'absolute',
        left: x,
        top: y,
        width: shownWidth,
        zIndex: drag ? 10_000 : item.z,
        transform: `rotate(${drag ? 0 : item.rotation}deg)`,
        bgcolor: item.pending ? 'desk.suggestion' : flat ? 'transparent' : background,
        border: item.pending ? 2 : card && !flat ? 1 : 0,
        borderStyle: item.pending ? 'dashed' : 'solid',
        borderColor: item.pending ? 'primary.main' : 'desk.line',
        borderRadius: card || item.pending ? `${radii.md}px` : 0,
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

      <Stack direction="row" sx={{ alignItems: 'center', px: 0.5, color: 'text.secondary' }}>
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
        {collapsed ? (
          <Stack direction="row" spacing={0.75} sx={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
            {Icon && <Icon fontSize="small" aria-hidden="true" />}
            <Typography variant="label" noWrap>
              {kindLabel ?? title}
            </Typography>
          </Stack>
        ) : (
          <Typography variant="label" sx={{ flex: 1 }}>
            {kindLabel}
          </Typography>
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
          aria-label={`More actions for ${label}`}
          aria-haspopup="menu"
          onClick={(e) => setMenuAnchor(e.currentTarget)}
          size="small"
          sx={{ color: 'inherit' }}
        >
          <MoreHorizIcon fontSize="small" />
        </IconButton>
        <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>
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
      </Stack>

      <Box sx={{ px: 2, pb: collapsed ? 1.5 : 2 }}>{children}</Box>
    </Box>
  );
}
