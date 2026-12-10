import { Box, Stack, Typography } from '@mui/material';
import type { UseDesk } from '../../hooks/useDesk';
import { canGoInCollection, type DeskDropTarget } from '../../lib/deskDrop';
import { itemLabel, itemName, renamePatch } from '../../lib/labels';
import type { CollectionItem, DeskItem } from '../../lib/types';
import { findKind } from '../../plugins/registry';
import type { ItemBodyProps, MenuAction, OnItemChange } from '../../plugins/types';
import { AnalyzeItemButton } from '../assistant/AnalyzeItemButton';
import { HoverPreview } from '../items/HoverPreview';
import { DeskItemFrame } from './DeskItemFrame';

type Actions = Pick<UseDesk, 'updateItem' | 'moveItem' | 'bringToFront' | 'removeItem' | 'keepItem' | 'discardItem' | 'moveIntoFolder' | 'moveIntoCollection'> & {
  setDropHover?: (target: DeskDropTarget | null) => void;
  /** Desk folders on this desk, for the "Put in …" menu entries. */
  collections?: CollectionItem[];
};

/**
 * One desk item: its frame, plus the editor its plugin defines. Nothing here knows
 * about any particular kind; it all comes from the kind's definition in the registry.
 */
export function DeskItemView({ item, actions }: { item: DeskItem; actions: Actions }) {
  const onChange: OnItemChange = (patch, options) => actions.updateItem(item.id, patch, options);
  const def = findKind(item.kind);
  const label = itemLabel(item);

  // Keyboard alternative to dragging an item onto a desk folder.
  const collectionActions: MenuAction[] = canGoInCollection(item)
    ? (actions.collections ?? []).map((c) => ({ label: `Put in ${c.title || 'Desk folder'}`, onSelect: () => void actions.moveIntoCollection(item.id, c.id) }))
    : [];
  const kindActions = def?.menuActions?.(item as never, (patch) => actions.updateItem(item.id, patch)) ?? [];
  const style = def?.frame?.(item as never) ?? {};
  const Body = def?.Body as React.ComponentType<ItemBodyProps<DeskItem['kind']>> | undefined;
  const collapsible = Boolean(def) && def!.collapsible !== false;
  const collapsed = collapsible && Boolean(item.collapsed);

  return (
    <DeskItemFrame
      item={item}
      label={label}
      kindLabel={def?.handleLabel}
      background={style.background}
      card={style.card}
      flat={style.flat}
      width={style.width}
      collapsed={collapsed}
      onPickAccent={def ? (accent) => actions.updateItem(item.id, { accent }) : undefined}
      onToggleCollapsed={collapsible ? () => actions.updateItem(item.id, { collapsed: collapsed ? undefined : true }) : undefined}
      onResize={def && def.resizable !== false ? (w) => actions.updateItem(item.id, { width: w }) : undefined}
      name={itemName(item)}
      onRename={def ? (name) => actions.updateItem(item.id, renamePatch(item, name)) : undefined}
      icon={def?.icon}
      title={def?.name}
      // Suggestions are reviewed with Keep/Discard first; analysis comes after.
      handleExtras={item.pending || !def ? undefined : <AnalyzeItemButton item={item} label={label} />}
      extraActions={[...kindActions, ...collectionActions]}
      onMove={actions.moveItem}
      onActivate={actions.bringToFront}
      onRemove={actions.removeItem}
      onKeep={actions.keepItem}
      onDiscard={actions.discardItem}
      onDropHover={actions.setDropHover}
      onDropInto={(id, target) =>
        void (target.kind === 'folder' ? actions.moveIntoFolder(id, target) : actions.moveIntoCollection(id, target.collectionId))
      }
    >
      {collapsed ? (
        // Kinds that show their name in the title bar do not repeat it here.
        <RolledUp item={item} title={def?.handleLabel ? '' : itemName(item) || def?.summary(item as never)?.trim() || def?.name || ''} />
      ) : Body ? (
        <Body item={item as never} onChange={onChange} />
      ) : (
        <Typography variant="body2" color="text.secondary">
          This item needs a plugin that is not installed ({item.kind}). It is kept safe and will show again when the plugin is back.
        </Typography>
      )}
    </DeskItemFrame>
  );
}

/** What a rolled-up item still shows: its plugin's essentials, and a thumbnail if it has one. */
function RolledUp({ item, title }: { item: DeskItem; title: string }) {
  const def = findKind(item.kind)!;
  const facts = (def.essentials?.(item as never, new Date()) ?? []).filter((f) => f !== title);
  const thumb = def.thumbnail?.(item as never);
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
      {thumb && (
        <HoverPreview src={thumb}>
          <Box component="img" src={thumb} alt="" sx={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 1, flexShrink: 0 }} />
        </HoverPreview>
      )}
      <Stack sx={{ minWidth: 0 }}>
        {title && (
          <Typography
            variant="body1"
            sx={{ fontWeight: 600, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere' }}
          >
            {title}
          </Typography>
        )}
        {facts.map((f) => (
          <Typography key={f} variant="body2" color="text.secondary" noWrap title={f}>
            {f}
          </Typography>
        ))}
      </Stack>
    </Stack>
  );
}
