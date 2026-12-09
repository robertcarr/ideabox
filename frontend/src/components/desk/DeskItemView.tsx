import { Typography } from '@mui/material';
import type { UseDesk } from '../../hooks/useDesk';
import { canGoInCollection, type DeskDropTarget } from '../../lib/deskDrop';
import { itemLabel } from '../../lib/labels';
import type { CollectionItem, DeskItem } from '../../lib/types';
import { findKind } from '../../plugins/registry';
import type { ItemBodyProps, MenuAction, OnItemChange } from '../../plugins/types';
import { AnalyzeItemButton } from '../assistant/AnalyzeItemButton';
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

  return (
    <DeskItemFrame
      item={item}
      label={label}
      kindLabel={def?.handleLabel}
      background={style.background}
      card={style.card}
      flat={style.flat}
      width={style.width}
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
      {Body ? (
        <Body item={item as never} onChange={onChange} />
      ) : (
        <Typography variant="body2" color="text.secondary">
          This item needs a plugin that is not installed ({item.kind}). It is kept safe and will show again when the plugin is back.
        </Typography>
      )}
    </DeskItemFrame>
  );
}
