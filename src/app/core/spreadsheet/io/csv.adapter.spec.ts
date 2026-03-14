import { describe, expect, it } from 'vitest';
import { CsvAdapter } from './csv.adapter';

describe('CsvAdapter', () => {
  it('imports csv into a fresh workbook active sheet', () => {
    const adapter = new CsvAdapter();
    const workbook = adapter.import('Name,Value\nAlpha,10\nBeta,20');

    expect(workbook.sheets).toHaveLength(1);
    expect(workbook.sheets[0].cells).toEqual([
      { row: 0, col: 0, rawInput: 'Name' },
      { row: 0, col: 1, rawInput: 'Value' },
      { row: 1, col: 0, rawInput: 'Alpha' },
      { row: 1, col: 1, rawInput: '10' },
      { row: 2, col: 0, rawInput: 'Beta' },
      { row: 2, col: 1, rawInput: '20' },
    ]);
  });
});
