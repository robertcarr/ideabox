/**
 * A tiny spreadsheet engine for the desk's sheet item.
 *
 * Cells hold what the person typed. A cell starting with "=" is a formula:
 *   numbers, cell references (B2), + - * /, parentheses, and
 *   SUM, AVERAGE (or AVG), MIN, MAX, COUNT over references or ranges (B2:B5).
 *
 * Formulas are parsed by hand, never passed to eval, so typed text cannot run code.
 */

export const SHEET_LIMITS = { rows: 30, cols: 10 } as const;

export type Grid = string[][];

/** A computed cell: a number, text, or an error code like "#REF!". */
export type CellValue = number | string;

export const ERRORS = {
  ref: '#REF!',
  value: '#VALUE!',
  div0: '#DIV/0!',
  cycle: '#CYCLE!',
  parse: '#ERROR!',
} as const;

export function isError(v: CellValue): boolean {
  return typeof v === 'string' && v.startsWith('#') && v.endsWith('!');
}

export function colName(c: number): string {
  return String.fromCharCode(65 + c);
}

export function cellName(r: number, c: number): string {
  return `${colName(c)}${r + 1}`;
}

/** "B3" -> [2, 1] (row, col), or null. */
export function parseRef(ref: string): [number, number] | null {
  const m = /^([A-Z])(\d{1,3})$/.exec(ref.toUpperCase());
  if (!m) return null;
  return [Number(m[2]) - 1, m[1].charCodeAt(0) - 65];
}

export function emptyGrid(rows: number, cols: number): Grid {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => ''));
}

// ---- Parsing ---------------------------------------------------------------

type Token =
  | { t: 'num'; v: number }
  | { t: 'ref'; v: string }
  | { t: 'fn'; v: string }
  | { t: 'op'; v: string };

class FormulaError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
    } else if (/[0-9.]/.test(ch)) {
      const m = /^\d*\.?\d+(?:e[+-]?\d+)?/i.exec(src.slice(i));
      if (!m) throw new FormulaError(ERRORS.parse);
      tokens.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
    } else if (/[A-Za-z]/.test(ch)) {
      const m = /^[A-Za-z]+\d*/.exec(src.slice(i))!;
      const word = m[0].toUpperCase();
      tokens.push(/\d$/.test(word) ? { t: 'ref', v: word } : { t: 'fn', v: word });
      i += m[0].length;
    } else if ('+-*/(),:'.includes(ch)) {
      tokens.push({ t: 'op', v: ch });
      i++;
    } else {
      throw new FormulaError(ERRORS.parse);
    }
  }
  return tokens;
}

const FUNCTIONS: Record<string, (xs: number[]) => number> = {
  SUM: (xs) => xs.reduce((a, b) => a + b, 0),
  AVERAGE: (xs) => {
    if (xs.length === 0) throw new FormulaError(ERRORS.div0);
    return xs.reduce((a, b) => a + b, 0) / xs.length;
  },
  MIN: (xs) => (xs.length ? Math.min(...xs) : 0),
  MAX: (xs) => (xs.length ? Math.max(...xs) : 0),
  COUNT: (xs) => xs.length,
};
FUNCTIONS.AVG = FUNCTIONS.AVERAGE;

// ---- Evaluation --------------------------------------------------------------

/** Computes every cell. Results are cached per call, and cycles become #CYCLE!. */
export function evaluate(grid: Grid): CellValue[][] {
  const cache = new Map<string, CellValue>();
  const visiting = new Set<string>();

  const valueAt = (r: number, c: number): CellValue => {
    if (r < 0 || c < 0 || r >= grid.length || c >= (grid[r]?.length ?? 0)) throw new FormulaError(ERRORS.ref);
    const key = `${r},${c}`;
    if (cache.has(key)) return cache.get(key)!;
    if (visiting.has(key)) throw new FormulaError(ERRORS.cycle);
    visiting.add(key);
    let value: CellValue;
    try {
      value = computeCell(grid[r][c]);
    } catch (err) {
      value = err instanceof FormulaError ? err.code : ERRORS.parse;
    } finally {
      visiting.delete(key);
    }
    cache.set(key, value);
    return value;
  };

  const computeCell = (raw: string): CellValue => {
    const text = raw.trim();
    if (!text.startsWith('=')) {
      if (text === '') return '';
      const n = Number(text.replace(/,/g, ''));
      return Number.isFinite(n) ? n : raw;
    }
    const tokens = tokenize(text.slice(1));
    let pos = 0;
    const peek = () => tokens[pos];
    const take = (v?: string) => {
      const tok = tokens[pos];
      if (!tok || (v !== undefined && tok.v !== v)) throw new FormulaError(ERRORS.parse);
      pos++;
      return tok;
    };

    const asNumber = (v: CellValue): number => {
      if (typeof v === 'number') return v;
      if (isError(v)) throw new FormulaError(v);
      if (v === '') return 0;
      throw new FormulaError(ERRORS.value);
    };

    /** Values for a function argument: a single expression or a range. */
    const argValues = (): number[] => {
      const tok = peek();
      if (tok?.t === 'ref' && tokens[pos + 1]?.v === ':') {
        const from = parseRef(take().v as string);
        take(':');
        const to = parseRef(take().v as string);
        if (!from || !to) throw new FormulaError(ERRORS.ref);
        const out: number[] = [];
        for (let r = Math.min(from[0], to[0]); r <= Math.max(from[0], to[0]); r++) {
          for (let c = Math.min(from[1], to[1]); c <= Math.max(from[1], to[1]); c++) {
            const v = valueAt(r, c);
            if (isError(v)) throw new FormulaError(v as string);
            if (typeof v === 'number') out.push(v); // text and blanks are skipped, as in other spreadsheets
          }
        }
        return out;
      }
      return [expr()];
    };

    const primary = (): number => {
      const tok = take();
      if (tok.t === 'num') return tok.v;
      if (tok.t === 'ref') {
        const at = parseRef(tok.v);
        if (!at) throw new FormulaError(ERRORS.ref);
        return asNumber(valueAt(at[0], at[1]));
      }
      if (tok.t === 'fn') {
        const fn = FUNCTIONS[tok.v];
        if (!fn) throw new FormulaError(ERRORS.parse);
        take('(');
        const values: number[] = [];
        if (peek()?.v !== ')') {
          values.push(...argValues());
          while (peek()?.v === ',') {
            take(',');
            values.push(...argValues());
          }
        }
        take(')');
        return fn(values);
      }
      if (tok.v === '(') {
        const v = expr();
        take(')');
        return v;
      }
      if (tok.v === '-') return -primary();
      if (tok.v === '+') return primary();
      throw new FormulaError(ERRORS.parse);
    };

    const term = (): number => {
      let v = primary();
      while (peek()?.v === '*' || peek()?.v === '/') {
        const op = take().v;
        const rhs = primary();
        if (op === '/' && rhs === 0) throw new FormulaError(ERRORS.div0);
        v = op === '*' ? v * rhs : v / rhs;
      }
      return v;
    };

    function expr(): number {
      let v = term();
      while (peek()?.v === '+' || peek()?.v === '-') {
        const op = take().v;
        v = op === '+' ? v + term() : v - term();
      }
      return v;
    }

    const result = expr();
    if (pos !== tokens.length) throw new FormulaError(ERRORS.parse);
    return Math.round(result * 1e10) / 1e10;
  };

  return grid.map((row, r) => row.map((_, c) => valueAt(r, c)));
}

const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 });

export function formatValue(v: CellValue): string {
  return typeof v === 'number' ? numberFormat.format(v) : v;
}

/** Tab-separated text (copied from Excel, Sheets, or a table) as a grid. */
export function parseTabular(text: string): Grid | null {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
  if (lines.length < 2 || !lines.some((l) => l.includes('\t'))) return null;
  const rows = lines.slice(0, SHEET_LIMITS.rows).map((l) => l.split('\t').slice(0, SHEET_LIMITS.cols));
  const width = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => [...r, ...Array.from({ length: width - r.length }, () => '')]);
}

/** Writes `block` into `grid` starting at (row, col), growing the grid within the limits. */
export function pasteBlock(grid: Grid, row: number, col: number, block: Grid): Grid {
  const rows = Math.min(SHEET_LIMITS.rows, Math.max(grid.length, row + block.length));
  const cols = Math.min(SHEET_LIMITS.cols, Math.max(grid[0]?.length ?? 0, col + (block[0]?.length ?? 0)));
  const out = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => grid[r]?.[c] ?? ''));
  block.forEach((line, dr) =>
    line.forEach((v, dc) => {
      if (row + dr < rows && col + dc < cols) out[row + dr][col + dc] = v;
    }),
  );
  return out;
}

/** The sheet as plain text, one row per line, for the assistant. */
export function sheetToText(grid: Grid): string {
  const values = evaluate(grid);
  return values
    .map((row) => row.map(formatValue).join(' | '))
    .filter((line) => line.replace(/[\s|]/g, ''))
    .join('\n');
}
