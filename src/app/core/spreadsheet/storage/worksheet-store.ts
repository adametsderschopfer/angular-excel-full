import {
  CellRecord,
  ColMeta,
  EMPTY_VALUE,
  PackedCellKey,
  RowMeta,
  WorksheetData,
  WorksheetId,
} from '../models/spreadsheet.types';
import { formatCellAddress, packCellKey } from '../utils/cell-address.util';

export class WorksheetStore {
  createSheet(id: WorksheetId, name: string, rowCount = 10_000, colCount = 1_000): WorksheetData {
    return {
      id,
      name,
      rowCount,
      colCount,
      cells: new Map<PackedCellKey, CellRecord>(),
      rowMeta: new Map<number, RowMeta>(),
      colMeta: new Map<number, ColMeta>(),
      merges: [],
      filters: [],
    };
  }

  getCell(sheet: WorksheetData, row: number, col: number): CellRecord | null {
    return sheet.cells.get(packCellKey(row, col)) ?? null;
  }

  upsertCell(sheet: WorksheetData, cell: CellRecord): void {
    sheet.cells.set(cell.key, cell);
  }

  removeCell(sheet: WorksheetData, row: number, col: number): void {
    sheet.cells.delete(packCellKey(row, col));
  }

  ensureCell(sheet: WorksheetData, row: number, col: number): CellRecord {
    const existing = this.getCell(sheet, row, col);
    if (existing) {
      return existing;
    }
    return {
      key: packCellKey(row, col),
      row,
      col,
      rawInput: '',
      formula: null,
      ast: null,
      value: EMPTY_VALUE,
      display: '',
      references: [],
      volatile: false,
      parseError: null,
    };
  }

  listCells(sheet: WorksheetData): CellRecord[] {
    return Array.from(sheet.cells.values());
  }

  listVisibleCells(sheet: WorksheetData, startRow: number, endRow: number, startCol: number, endCol: number): CellRecord[] {
    const result: CellRecord[] = [];
    for (let row = startRow; row <= endRow; row += 1) {
      for (let col = startCol; col <= endCol; col += 1) {
        const cell = this.getCell(sheet, row, col);
        if (cell) {
          result.push(cell);
        }
      }
    }
    return result;
  }

  addressOf(row: number, col: number): string {
    return formatCellAddress(row, col);
  }
}

