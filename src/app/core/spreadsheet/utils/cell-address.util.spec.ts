import {
  columnIndexToLabel,
  columnLabelToIndex,
  formatCellAddress,
  packCellKey,
  parseCellAddress,
  shiftCellReference,
  unpackCellKey,
} from './cell-address.util';

describe('cell-address.util', () => {
  it('roundtrips column labels', () => {
    expect(columnIndexToLabel(0)).toBe('A');
    expect(columnIndexToLabel(25)).toBe('Z');
    expect(columnIndexToLabel(26)).toBe('AA');
    expect(columnLabelToIndex('AA')).toBe(26);
  });

  it('parses absolute references', () => {
    expect(parseCellAddress('$BC$14')).toEqual({
      address: '$BC$14',
      row: 13,
      col: 54,
      rowAbsolute: true,
      colAbsolute: true,
    });
  });

  it('packs and unpacks cell keys', () => {
    const key = packCellKey(15, 27);
    expect(unpackCellKey(key)).toEqual({ row: 15, col: 27 });
  });

  it('shifts only relative axes', () => {
    const shifted = shiftCellReference(
      { sheetId: 'sheet-1', row: 2, col: 2, rowAbsolute: true, colAbsolute: false },
      4,
      3,
    );
    expect(formatCellAddress(shifted.row, shifted.col, shifted.rowAbsolute, shifted.colAbsolute)).toBe('F$3');
  });
});
