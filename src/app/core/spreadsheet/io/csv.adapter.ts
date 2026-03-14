import { SerializedWorkbook, WorksheetId } from '../models/spreadsheet.types';
import { SpreadsheetEngineImpl } from '../engine/spreadsheet-engine';
import { formatCellAddress } from '../utils/cell-address.util';

export class CsvAdapter {
  import(csvText: string, targetSheetId?: WorksheetId): SerializedWorkbook {
    const engine = new SpreadsheetEngineImpl();
    const sheetId = targetSheetId ?? engine.getWorkbookSnapshot().activeSheetId;
    engine.pasteTsv(sheetId, 'A1', this.csvToTsv(csvText));
    return engine.serialize();
  }

  export(workbook: SerializedWorkbook, sheetId = workbook.activeSheetId): string {
    const sheet = workbook.sheets.find((candidate) => candidate.id === sheetId);
    if (!sheet) {
      return '';
    }

    const matrix = new Map<string, string>();
    let maxRow = 0;
    let maxCol = 0;

    for (const cell of sheet.cells) {
      matrix.set(`${cell.row}:${cell.col}`, cell.rawInput);
      maxRow = Math.max(maxRow, cell.row);
      maxCol = Math.max(maxCol, cell.col);
    }

    const rows: string[] = [];
    for (let row = 0; row <= maxRow; row += 1) {
      const values: string[] = [];
      for (let col = 0; col <= maxCol; col += 1) {
        const raw = matrix.get(`${row}:${col}`) ?? '';
        values.push(escapeCsv(raw));
      }
      rows.push(values.join(','));
    }

    return rows.join('\r\n');
  }

  private csvToTsv(csvText: string): string {
    const rows: string[][] = [];
    let current = '';
    let row: string[] = [];
    let inQuotes = false;

    for (let index = 0; index < csvText.length; index += 1) {
      const char = csvText[index];
      const next = csvText[index + 1];

      if (char === '"') {
        if (inQuotes && next === '"') {
          current += '"';
          index += 1;
          continue;
        }
        inQuotes = !inQuotes;
        continue;
      }

      if (char === ',' && !inQuotes) {
        row.push(current);
        current = '';
        continue;
      }

      if ((char === '\n' || (char === '\r' && next === '\n')) && !inQuotes) {
        row.push(current);
        rows.push(row);
        row = [];
        current = '';
        if (char === '\r') {
          index += 1;
        }
        continue;
      }

      current += char;
    }

    if (current.length > 0 || row.length > 0) {
      row.push(current);
      rows.push(row);
    }

    return rows.map((rowValues) => rowValues.join('\t')).join('\n');
  }
}

function escapeCsv(value: string): string {
  if (/[,"\n\r]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

