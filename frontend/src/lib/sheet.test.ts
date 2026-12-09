import { describe, expect, it } from 'vitest';
import { ERRORS, evaluate, formatValue, parseRef, parseTabular, pasteBlock, sheetToText } from './sheet';

describe('evaluate', () => {
  it('reads numbers and keeps text', () => {
    expect(evaluate([['12', 'hello', '', '1,200']])).toEqual([[12, 'hello', '', 1200]]);
  });

  it('does arithmetic with precedence, parentheses and unary minus', () => {
    expect(evaluate([['=1+2*3', '=(1+2)*3', '=-4+10/4', '=0.1+0.2']])).toEqual([[7, 9, -1.5, 0.3]]);
  });

  it('follows references, including chains', () => {
    expect(evaluate([['2', '=A1*3', '=B1+A1']])[0]).toEqual([2, 6, 8]);
  });

  it('computes the seeded budget', () => {
    const grid = [
      ['Part', 'Qty', 'Unit cost', 'Total'],
      ['Panel', '1', '64', '=B2*C2'],
      ['Battery', '1', '28', '=B3*C3'],
      ['Fabric', '2', '12', '=B4*C4'],
      ['Total', '', '', '=SUM(D2:D4)'],
    ];
    expect(evaluate(grid)[4][3]).toBe(116);
  });

  it('supports SUM, AVERAGE, AVG, MIN, MAX and COUNT over ranges and lists, skipping text', () => {
    const grid = [
      ['1', 'x', '=SUM(A1:A3)', '=AVERAGE(A1:A3)', '=AVG(A1,A2)', '=MIN(A1:A3)', '=MAX(A1:A3, 10)', '=COUNT(A1:B3)'],
      ['2', '', '', '', '', '', '', ''],
      ['6', '', '', '', '', '', '', ''],
    ];
    expect(evaluate(grid)[0].slice(2)).toEqual([9, 3, 1.5, 1, 10, 3]);
  });

  it('treats lowercase function names and references the same', () => {
    expect(evaluate([['4', '=sum(a1:a1)*b1'.replace('b1', 'a1')]])[0][1]).toBe(16);
  });

  it('reports errors instead of throwing', () => {
    const [row] = evaluate([['=1/0', '=Z9', '=A1+1', '=hello', '=1+', '=C1', 'text', '=G1*2']]);
    expect(row[0]).toBe(ERRORS.div0);
    expect(row[1]).toBe(ERRORS.ref);
    expect(row[2]).toBe(ERRORS.div0); // errors propagate
    expect(row[3]).toBe(ERRORS.parse); // unknown function
    expect(row[4]).toBe(ERRORS.parse);
    expect(row[7]).toBe(ERRORS.value); // text in arithmetic
  });

  it('detects cycles', () => {
    const [row] = evaluate([['=B1', '=A1', '=C1']]);
    expect(row).toEqual([ERRORS.cycle, ERRORS.cycle, ERRORS.cycle]);
  });

  it('never runs typed code', () => {
    const [row] = evaluate([['=alert(1)', '=constructor', '=1;2', '=`x`']]);
    expect(row.every((v) => typeof v === 'string' && v.startsWith('#'))).toBe(true);
  });
});

describe('helpers', () => {
  it('parses references', () => {
    expect(parseRef('B3')).toEqual([2, 1]);
    expect(parseRef('b10')).toEqual([9, 1]);
    expect(parseRef('3B')).toBeNull();
  });

  it('formats numbers for display', () => {
    expect(formatValue(1234.5)).toMatch(/1.?234\.5/);
    expect(formatValue('#REF!')).toBe('#REF!');
  });

  it('recognises tab-separated text and pads ragged rows', () => {
    expect(parseTabular('a\tb\nc')).toEqual([
      ['a', 'b'],
      ['c', ''],
    ]);
    expect(parseTabular('just one line')).toBeNull();
    expect(parseTabular('two\nlines without tabs')).toBeNull();
  });

  it('pastes a block, growing the grid', () => {
    const out = pasteBlock([['1']], 1, 1, [['a', 'b']]);
    expect(out).toEqual([
      ['1', '', ''],
      ['', 'a', 'b'],
    ]);
  });

  it('writes the computed sheet as text for the assistant', () => {
    expect(sheetToText([['Qty', '=2*3'], ['', '']])).toBe('Qty | 6');
  });
});
