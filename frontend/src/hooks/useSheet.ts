import { useCallback, useMemo } from 'react';
import { evaluate, parseTabular, pasteBlock, SHEET_LIMITS, type CellValue, type Grid } from '../lib/sheet';
import type { DeskItemPatch, SheetItem } from '../lib/types';

type OnChange = (patch: DeskItemPatch, options?: { debounce?: boolean }) => void;

export interface UseSheet {
  values: CellValue[][];
  rows: number;
  cols: number;
  canAddRow: boolean;
  canAddColumn: boolean;
  setCell: (r: number, c: number, raw: string) => void;
  addRow: () => void;
  addColumn: () => void;
  removeRow: () => void;
  removeColumn: () => void;
  /** Pastes tab- or newline-separated text at a cell. Returns false for plain text, which the input handles itself. */
  pasteAt: (r: number, c: number, text: string) => boolean;
}

export function useSheet(item: SheetItem, onChange: OnChange): UseSheet {
  const cells = item.cells;
  const rows = cells.length;
  const cols = cells[0]?.length ?? 0;
  const values = useMemo(() => evaluate(cells), [cells]);

  const save = useCallback((next: Grid, debounce = false) => onChange({ cells: next }, { debounce }), [onChange]);

  const setCell = useCallback(
    (r: number, c: number, raw: string) => save(cells.map((row, ri) => (ri === r ? row.map((v, ci) => (ci === c ? raw : v)) : row)), true),
    [cells, save],
  );

  const addRow = useCallback(() => {
    if (rows < SHEET_LIMITS.rows) save([...cells, Array.from({ length: cols }, () => '')]);
  }, [cells, rows, cols, save]);

  const addColumn = useCallback(() => {
    if (cols < SHEET_LIMITS.cols) save(cells.map((row) => [...row, '']));
  }, [cells, cols, save]);

  const removeRow = useCallback(() => {
    if (rows > 1) save(cells.slice(0, -1));
  }, [cells, rows, save]);

  const removeColumn = useCallback(() => {
    if (cols > 1) save(cells.map((row) => row.slice(0, -1)));
  }, [cells, cols, save]);

  const pasteAt = useCallback(
    (r: number, c: number, text: string) => {
      const block = parseTabular(text) ?? (text.includes('\t') ? [text.replace(/\n$/, '').split('\t')] : null);
      if (!block) return false;
      save(pasteBlock(cells, r, c, block));
      return true;
    },
    [cells, save],
  );

  return {
    values,
    rows,
    cols,
    canAddRow: rows < SHEET_LIMITS.rows,
    canAddColumn: cols < SHEET_LIMITS.cols,
    setCell,
    addRow,
    addColumn,
    removeRow,
    removeColumn,
    pasteAt,
  };
}
