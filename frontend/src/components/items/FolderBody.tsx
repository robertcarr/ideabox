import CreateNewFolderIcon from '@mui/icons-material/CreateNewFolderOutlined';
import FolderIcon from '@mui/icons-material/Folder';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import FileIcon from '@mui/icons-material/InsertDriveFileOutlined';
import ImageFileIcon from '@mui/icons-material/ImageOutlined';
import UploadIcon from '@mui/icons-material/UploadFileOutlined';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  InputBase,
  LinearProgress,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { RichTreeView } from '@mui/x-tree-view/RichTreeView';
import { TreeItem, TreeItemLabel, type TreeItemProps } from '@mui/x-tree-view/TreeItem';
import { useRichTreeViewApiRef, useTreeItemModel } from '@mui/x-tree-view/hooks';
import { createContext, forwardRef, useContext, useEffect, useRef, useState, type DragEvent, type FormEvent, type HTMLAttributes, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { useDeskPlacement, useFolderHover } from '../../hooks/deskDrop';
import { useFolder } from '../../hooks/useFolder';
import { canPlaceOnDesk, FILE_DRAG_TYPE } from '../../lib/deskDrop';
import { formatBytes } from '../../lib/files';
import type { FolderTreeNode, ParentId } from '../../lib/folders';
import type { FolderEntry, FolderItem, ID } from '../../lib/types';
import { visuallyHidden } from '../../theme/a11y';
import { desk } from '../../theme/tokens';
import type { OnItemChange } from './ItemBodies';

const dateFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

type Dialogs = { kind: 'move' | 'delete'; entry: FolderEntry } | null;

// ---- One tree item: icon, name, size, and file drops ------------------------------

interface TreeItemContext {
  expanded: ID[];
  dropOn: ID | null;
  onDragOver: (e: DragEvent, node: FolderTreeNode) => void;
  onDrop: (e: DragEvent, node: FolderTreeNode) => void;
  onOpenFile: (id: ID) => void;
  parentOf: (id: ID) => ParentId;
  /** The folder item this tree belongs to, for drags out onto the desk. */
  folderItemId: ID;
}

const ItemContext = createContext<TreeItemContext | null>(null);

function nodeMeta(node: FolderTreeNode): string {
  if (node.type === 'file') return formatBytes(node.size ?? 0);
  const n = node.children?.length ?? 0;
  return n === 0 ? 'empty' : `${n} item${n === 1 ? '' : 's'}`;
}

interface LabelSlotProps extends HTMLAttributes<HTMLDivElement> {
  node?: FolderTreeNode;
  open?: boolean;
  // Passed by the tree to every slot; not for the DOM.
  ownerState?: unknown;
  editable?: boolean;
}

/** The tree's label slot: icon, name and size. The name itself stays the item's plain-text label, so renaming and type-ahead work. */
const FolderItemLabel = forwardRef<HTMLDivElement, LabelSlotProps>(function FolderItemLabel(
  { node, open, ownerState: _ownerState, editable: _editable, children, ...rest },
  ref,
) {
  const isFolder = node?.type === 'folder';
  const Icon = isFolder ? (open ? FolderOpenIcon : FolderIcon) : node?.mime?.startsWith('image/') ? ImageFileIcon : FileIcon;
  return (
    <TreeItemLabel {...rest} ref={ref}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
        <Icon fontSize="small" aria-hidden="true" sx={{ color: isFolder ? 'idea.amber' : 'text.secondary', flexShrink: 0 }} />
        <Typography component="span" variant="body2" noWrap sx={{ flex: 1, minWidth: 0, fontWeight: isFolder ? 600 : 400 }}>
          {children}
        </Typography>
        {node && (
          <Typography component="span" variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>
            <Box component="span" sx={visuallyHidden}>
              ,{' '}
            </Box>
            {nodeMeta(node)}
          </Typography>
        )}
      </Stack>
    </TreeItemLabel>
  );
});

const FolderTreeItem = forwardRef<HTMLLIElement, TreeItemProps>(function FolderTreeItem(props, ref) {
  const node = useTreeItemModel<FolderTreeNode>(props.itemId);
  const ctx = useContext(ItemContext)!;
  if (!node) return <TreeItem {...props} ref={ref} />;
  const isFolder = node.type === 'folder';

  return (
    <TreeItem
      {...props}
      ref={ref}
      slots={{ label: FolderItemLabel }}
      slotProps={{
        label: { node, open: isFolder && ctx.expanded.includes(node.id) } as object,
        // Clicks in the rename box must not reach the row: the row would take focus back,
        // which blurs the box and saves the name half-typed.
        labelInput: {
          onClick: (e: MouseEvent) => e.stopPropagation(),
          onMouseDown: (e: MouseEvent) => e.stopPropagation(),
          onPointerDown: (e: PointerEvent) => e.stopPropagation(),
          onDoubleClick: (e: MouseEvent) => e.stopPropagation(),
        } as object,
        content: {
          'data-drop-target': ctx.dropOn === node.id ? 'true' : undefined,
          // Where a desk item dropped on this row should go: the folder itself, or a file's folder.
          'data-folder-entry': isFolder ? node.id : (ctx.parentOf(node.id) ?? ''),
          onDragOver: (e: DragEvent) => ctx.onDragOver(e, node),
          onDrop: (e: DragEvent) => ctx.onDrop(e, node),
          onDoubleClick: () => !isFolder && ctx.onOpenFile(node.id),
          // Files can be dragged out onto the desk (images become image items there).
          draggable: !isFolder,
          onDragStart: isFolder
            ? undefined
            : (e: DragEvent) => {
                e.dataTransfer.setData(FILE_DRAG_TYPE, JSON.stringify({ folderItemId: ctx.folderItemId, entryId: node.id }));
                e.dataTransfer.effectAllowed = 'move';
              },
        } as object,
      }}
    />
  );
});

// ---- The widget ----------------------------------------------------------------------

function NameForm({ label, onSubmit, onCancel }: { label: string; onSubmit: (name: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (value.trim()) onSubmit(value);
  };
  return (
    <Stack component="form" direction="row" spacing={1} onSubmit={submit} sx={{ alignItems: 'center' }}>
      <TextField
        label={label}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onCancel();
          }
        }}
        size="small"
        autoFocus
        fullWidth
        slotProps={{ htmlInput: { maxLength: 100 } }}
      />
      <Button type="submit" variant="contained" size="small" disabled={!value.trim()}>
        Create
      </Button>
      <Button size="small" color="inherit" onClick={onCancel}>
        Cancel
      </Button>
    </Stack>
  );
}

/**
 * A folder tree (MUI X RichTreeView). Click a folder to open or close it, click
 * a file to select it, double-click a file to download it. F2 renames, Delete
 * deletes; everything else on the keyboard is the tree's standard behaviour.
 */
export function FolderBody({ item, onChange }: { item: FolderItem; onChange: OnItemChange }) {
  const folder = useFolder(item, onChange);
  const apiRef = useRichTreeViewApiRef<FolderTreeNode>();
  const fileInput = useRef<HTMLInputElement>(null);
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<ID | null>(null);
  const [focusId, setFocusId] = useState<ID | null>(null);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [dropOn, setDropOn] = useState<ID | 'root' | null>(null);
  const [announce, setAnnounce] = useState('');

  const { selected } = folder;
  const placement = useDeskPlacement();
  // A desk item (e.g. an image) being dragged over this folder.
  const hover = useFolderHover();
  const hoverHere = hover?.folderItemId === item.id;
  const highlight = hoverHere ? (hover.parentId ?? 'root') : dropOn;
  const topName = item.title || 'Top level';
  const where = folder.targetPath.length ? [topName, ...folder.targetPath.map((f) => f.name)].join(' › ') : topName;
  const entryById = (id: ID) => item.entries.find((e) => e.id === id);

  // Start inline editing once the item has been made editable.
  useEffect(() => {
    if (renamingId) apiRef.current?.setEditedItem?.(renamingId);
  }, [renamingId, apiRef]);

  // Focus an item after it has rendered (e.g. a folder that was just created).
  useEffect(() => {
    if (focusId && apiRef.current?.getItemDOMElement?.(focusId)) {
      apiRef.current.focusItem?.(null, focusId);
      setFocusId(null);
    }
  }, [focusId, folder.items, folder.expanded, apiRef]);

  const startRename = (id: ID) => setRenamingId(id);

  const onTreeKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || !selected) return; // typing in the rename box
    if (e.key === 'F2') startRename(selected.id);
    else if (e.key === 'Delete' || e.key === 'Backspace') setDialog({ kind: 'delete', entry: selected });
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // ---- Files dropped from the computer upload into the folder under the pointer. ----
  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer.types).includes('Files');
  const destOf = (node: FolderTreeNode): ParentId => (node.type === 'folder' ? node.id : (entryById(node.id)?.parentId ?? null));

  const itemContext: TreeItemContext = {
    expanded: folder.expanded,
    dropOn: highlight === 'root' ? null : highlight,
    onDragOver: (e, node) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setDropOn(destOf(node) ?? 'root');
    },
    onDrop: (e, node) => {
      e.preventDefault();
      e.stopPropagation();
      setDropOn(null);
      const files = Array.from(e.dataTransfer.files);
      if (files.length) void folder.upload(files, destOf(node));
    },
    parentOf: (id) => entryById(id)?.parentId ?? null,
    folderItemId: item.id,
    onOpenFile: (id) => {
      const entry = entryById(id);
      if (entry) void folder.download(entry);
    },
  };

  return (
    <Box
      data-drop-zone
      data-folder-item={item.id}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropOn('root');
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setDropOn(null);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDropOn(null);
        const files = Array.from(e.dataTransfer.files);
        if (files.length) void folder.upload(files);
      }}
      sx={{ outline: highlight === 'root' ? 2 : 0, outlineStyle: 'dashed', outlineColor: 'primary.main', outlineOffset: 4, borderRadius: 1 }}
    >
      <Stack spacing={1}>
        <InputBase
          value={item.title}
          onChange={(e) => onChange({ title: e.target.value }, { debounce: true })}
          placeholder="Untitled folder"
          slotProps={{ input: { 'aria-label': 'Folder title' } }}
          sx={{ typography: 'h3', width: '100%', '& input': { p: 0 } }}
        />

        <Stack direction="row" spacing={1}>
          <Button size="small" startIcon={<CreateNewFolderIcon />} onClick={() => setCreating(true)}>
            New folder
          </Button>
          <Button size="small" startIcon={<UploadIcon />} onClick={() => fileInput.current?.click()}>
            Upload files
          </Button>
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            aria-hidden="true"
            tabIndex={-1}
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length) void folder.upload(files);
              e.target.value = '';
            }}
          />
        </Stack>
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography variant="body2" color="text.secondary">
            New items go in:{' '}
            <Box component="strong" sx={{ color: 'text.primary' }}>
              {where}
            </Box>
          </Typography>
          {folder.target !== null && (
            <Button size="small" sx={{ minHeight: 32, py: 0 }} onClick={() => folder.select(null)}>
              Use top level
            </Button>
          )}
        </Stack>

        {creating && (
          <NameForm
            label="Folder name"
            onCancel={() => setCreating(false)}
            onSubmit={(name) => {
              const created = folder.createFolder(name);
              setCreating(false);
              setAnnounce(`Created folder ${created.name}.`);
              setFocusId(created.id);
            }}
          />
        )}

        <Box aria-live="polite">
          {folder.uploading > 0 && (
            <Stack spacing={0.5}>
              <LinearProgress aria-label="Uploading" />
              <Typography variant="body2" color="text.secondary">
                Uploading {folder.uploading} file{folder.uploading === 1 ? '' : 's'}…
              </Typography>
            </Stack>
          )}
          <Box component="span" sx={visuallyHidden}>
            {announce}
          </Box>
        </Box>
        {folder.error && (
          <Alert severity="error" role="alert" onClose={folder.clearError}>
            {folder.error}
          </Alert>
        )}

        {folder.items.length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center', border: 1, borderStyle: 'dashed', borderColor: 'desk.line', borderRadius: 1 }}>
            This folder is empty. Upload files or drop them here.
          </Typography>
        ) : (
          <ItemContext.Provider value={itemContext}>
            <RichTreeView<FolderTreeNode, false>
              apiRef={apiRef}
              aria-label={`Contents of ${topName}`}
              items={folder.items}
              expansionTrigger="content"
              expandedItems={folder.expanded}
              onExpandedItemsChange={(_, ids) => folder.setExpanded(ids)}
              selectedItems={selected?.id ?? null}
              onSelectedItemsChange={(_, id) => {
                folder.select(id);
                if (id !== renamingId) setRenamingId(null);
              }}
              isItemEditable={(node) => node.id === renamingId}
              onItemLabelChange={(id, label) => {
                folder.rename(id, label);
                setRenamingId(null);
              }}
              itemChildrenIndentation={desk.treeIndent}
              slots={{ item: FolderTreeItem }}
              onKeyDown={onTreeKeyDown}
              sx={{
                maxHeight: desk.treeMaxHeight,
                overflowY: 'auto',
                border: 1,
                borderColor: 'desk.line',
                borderRadius: 1,
                p: 0.5,
                // Indent guide lines
                '& .MuiTreeItem-groupTransition': { ml: 1.5, pl: 0, borderLeft: 1, borderColor: 'desk.line' },
                '& .MuiTreeItem-content': { minHeight: 36, gap: 0.5 },
                '& .MuiTreeItem-content[data-drop-target="true"]': {
                  bgcolor: 'desk.suggestion',
                  outline: 2,
                  outlineStyle: 'dashed',
                  outlineColor: 'primary.main',
                  outlineOffset: -2,
                },
              }}
            />
          </ItemContext.Provider>
        )}

        {selected && (
          <Stack
            direction="row"
            spacing={0.5}
            useFlexGap
            role="group"
            aria-label={`Actions for ${selected.name}`}
            sx={{ alignItems: 'center', flexWrap: 'wrap', borderTop: 1, borderColor: 'desk.line', pt: 1 }}
          >
            <Typography variant="body2" noWrap sx={{ flex: '1 1 100%', minWidth: 0 }}>
              <Box component="span" sx={{ color: 'text.secondary' }}>
                Selected:{' '}
              </Box>
              <strong>{selected.name}</strong>
              {selected.type === 'file' && (
                <Box component="span" sx={{ color: 'text.secondary' }}>
                  {` · ${formatBytes(selected.size ?? 0)} · ${dateFmt.format(new Date(selected.createdAt))}`}
                </Box>
              )}
            </Typography>
            {selected.type === 'file' && (
              <Button size="small" variant="outlined" onClick={() => void folder.download(selected)}>
                Download
              </Button>
            )}
            {placement && canPlaceOnDesk(selected) && (
              <Button size="small" color="inherit" onClick={() => placement.placeOnDesk(item.id, selected.id)}>
                Place on desk
              </Button>
            )}
            <Button size="small" color="inherit" onClick={() => startRename(selected.id)}>
              Rename
            </Button>
            <Button size="small" color="inherit" disabled={folder.targetsFor(selected.id).length === 0} onClick={() => setDialog({ kind: 'move', entry: selected })}>
              Move…
            </Button>
            <Button size="small" color="error" onClick={() => setDialog({ kind: 'delete', entry: selected })}>
              Delete
            </Button>
          </Stack>
        )}
      </Stack>

      <Dialog open={dialog?.kind === 'move'} onClose={() => setDialog(null)} fullWidth maxWidth="xs">
        <DialogTitle>Move “{dialog?.entry.name}” to</DialogTitle>
        <DialogContent sx={{ px: 1 }}>
          <List aria-label="Destination folders">
            {dialog?.kind === 'move' &&
              folder.targetsFor(dialog.entry.id).map((t) => (
                <ListItemButton
                  key={t.id ?? 'top'}
                  onClick={() => {
                    folder.move(dialog.entry.id, t.id);
                    setAnnounce(`Moved ${dialog.entry.name} to ${t.label}.`);
                    setFocusId(dialog.entry.id);
                    setDialog(null);
                  }}
                  sx={{ minHeight: 44, gap: 1.5 }}
                >
                  <FolderIcon fontSize="small" sx={{ color: 'idea.amber' }} aria-hidden="true" />
                  <ListItemText primary={t.id === null ? `${topName} (top level)` : t.label} />
                </ListItemButton>
              ))}
          </List>
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={() => setDialog(null)}>
            Cancel
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={dialog?.kind === 'delete'} onClose={() => setDialog(null)} fullWidth maxWidth="xs">
        <DialogTitle>Delete “{dialog?.entry.name}”?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {dialog?.entry.type === 'folder' && folder.countInside(dialog.entry.id) > 1
              ? `This folder and the ${folder.countInside(dialog.entry.id) - 1} items inside it will be deleted. This cannot be undone.`
              : 'This cannot be undone.'}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={() => setDialog(null)}>
            Cancel
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              const name = dialog!.entry.name;
              folder.remove(dialog!.entry.id);
              setAnnounce(`Deleted ${name}.`);
              setDialog(null);
            }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
