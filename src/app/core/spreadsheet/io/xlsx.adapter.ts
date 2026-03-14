import * as XLSX from 'xlsx';
import { CURRENT_WORKBOOK_VERSION, SerializedWorkbook } from '../models/spreadsheet.types';

export class XlsxAdapter {
  import(arrayBuffer: ArrayBuffer): SerializedWorkbook {
    const workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
    const serialized: SerializedWorkbook = {
      id: `workbook-${crypto.randomUUID()}`,
      name: workbook.Props?.Title || 'Imported Workbook',
      activeSheetId: `sheet-${crypto.randomUUID()}`,
      metadata: {
        version: CURRENT_WORKBOOK_VERSION,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        locale: 'ru-RU',
      },
      namedRanges: [],
      styleTable: {
        default: { numberFormat: 'general', textAlign: 'left', verticalAlign: 'middle' },
      },
      sheets: [],
    };

    workbook.SheetNames.forEach((sheetName, index) => {
      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false });
      const sheetId = index === 0 ? serialized.activeSheetId : `sheet-${crypto.randomUUID()}`;
      const cells = rows.flatMap((row, rowIndex) =>
        row.flatMap((value, colIndex) =>
          value === undefined || value === ''
            ? []
            : [{ row: rowIndex, col: colIndex, rawInput: String(value) }],
        ),
      );

      serialized.sheets.push({
        id: sheetId,
        name: sheetName,
        rowCount: Math.max(rows.length, 1000),
        colCount: Math.max(...rows.map((row) => row.length), 50),
        cells,
        rowMeta: [],
        colMeta: [],
        merges: [],
        filters: [],
      });
    });

    return serialized;
  }

  export(workbook: SerializedWorkbook): ArrayBuffer {
    const xlsxWorkbook = XLSX.utils.book_new();

    workbook.sheets.forEach((sheet) => {
      const matrix: string[][] = [];
      sheet.cells.forEach((cell) => {
        matrix[cell.row] ??= [];
        matrix[cell.row][cell.col] = cell.rawInput;
      });
      const worksheet = XLSX.utils.aoa_to_sheet(matrix);
      XLSX.utils.book_append_sheet(xlsxWorkbook, worksheet, sheet.name);
    });

    return XLSX.write(xlsxWorkbook, { type: 'array', bookType: 'xlsx' });
  }
}
