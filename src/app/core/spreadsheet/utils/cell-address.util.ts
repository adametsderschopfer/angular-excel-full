import { CellCoordinate, CellReference, PackedCellKey, RangeReference, WorksheetId } from '../models/spreadsheet.types';
import { ERROR_REF } from '../formula/spreadsheet-errors';

export const MAX_ROWS = 1_048_576;
export const MAX_COLS = 16_384;
const CELL_REF_PATTERN = /^(\$?)([A-Za-z]+)(\$?)(\d+)$/;

export interface ParsedCellAddress extends CellCoordinate {
  address: string;
  rowAbsolute: boolean;
  colAbsolute: boolean;
}

export function packCellKey(row: number, col: number): PackedCellKey {
  return row * MAX_COLS + col;
}

export function unpackCellKey(key: PackedCellKey): CellCoordinate {
  return { row: Math.floor(key / MAX_COLS), col: key % MAX_COLS };
}

export function columnIndexToLabel(index: number): string {
  let n = index + 1;
  let result = '';

  while (n > 0) {
    const remainder = (n - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    n = Math.floor((n - 1) / 26);
  }

  return result;
}

export function columnLabelToIndex(label: string): number {
  let result = 0;
  const normalized = label.toUpperCase();

  for (let index = 0; index < normalized.length; index += 1) {
    const code = normalized.charCodeAt(index);
    if (code < 65 || code > 90) {
      throw ERROR_REF(`Invalid column label "${label}".`);
    }
    result = result * 26 + (code - 64);
  }

  return result - 1;
}

export function parseCellAddress(address: string): ParsedCellAddress {
  const match = CELL_REF_PATTERN.exec(address.trim());
  if (!match) {
    throw ERROR_REF(`Invalid cell address "${address}".`);
  }

  const [, colAbsoluteToken, colLabel, rowAbsoluteToken, rowLabel] = match;
  const row = Number(rowLabel) - 1;
  const col = columnLabelToIndex(colLabel);

  if (!Number.isInteger(row) || row < 0 || row >= MAX_ROWS || col < 0 || col >= MAX_COLS) {
    throw ERROR_REF(`Cell address "${address}" is out of bounds.`);
  }

  return {
    address: `${colAbsoluteToken}${colLabel.toUpperCase()}${rowAbsoluteToken}${rowLabel}`,
    row,
    col,
    rowAbsolute: rowAbsoluteToken === '$',
    colAbsolute: colAbsoluteToken === '$',
  };
}

export function formatCellAddress(row: number, col: number, rowAbsolute = false, colAbsolute = false): string {
  const columnLabel = columnIndexToLabel(col);
  const rowLabel = String(row + 1);
  return `${colAbsolute ? '$' : ''}${columnLabel}${rowAbsolute ? '$' : ''}${rowLabel}`;
}

export function createCellReference(
  sheetId: WorksheetId,
  row: number,
  col: number,
  rowAbsolute = false,
  colAbsolute = false,
): CellReference {
  return { sheetId, row, col, rowAbsolute, colAbsolute };
}

export function formatCellReference(reference: CellReference): string {
  return formatCellAddress(reference.row, reference.col, reference.rowAbsolute, reference.colAbsolute);
}

export function shiftCellReference(reference: CellReference, rowDelta: number, colDelta: number): CellReference {
  const nextRow = reference.rowAbsolute ? reference.row : reference.row + rowDelta;
  const nextCol = reference.colAbsolute ? reference.col : reference.col + colDelta;
  return {
    ...reference,
    row: Math.max(0, nextRow),
    col: Math.max(0, nextCol),
  };
}

export function toRangeReference(sheetId: WorksheetId, startAddress: string, endAddress: string): RangeReference {
  const start = parseCellAddress(startAddress);
  const end = parseCellAddress(endAddress);
  return {
    sheetId,
    start: createCellReference(sheetId, Math.min(start.row, end.row), Math.min(start.col, end.col), start.rowAbsolute, start.colAbsolute),
    end: createCellReference(sheetId, Math.max(start.row, end.row), Math.max(start.col, end.col), end.rowAbsolute, end.colAbsolute),
  };
}

export function* iterateRange(start: CellCoordinate, end: CellCoordinate): Generator<CellCoordinate> {
  const startRow = Math.min(start.row, end.row);
  const endRow = Math.max(start.row, end.row);
  const startCol = Math.min(start.col, end.col);
  const endCol = Math.max(start.col, end.col);

  for (let row = startRow; row <= endRow; row += 1) {
    for (let col = startCol; col <= endCol; col += 1) {
      yield { row, col };
    }
  }
}

