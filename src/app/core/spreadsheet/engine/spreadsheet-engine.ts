import {
  CellRecord,
  CellSnapshot,
  CellValue,
  EngineBatchResult,
  EngineEvent,
  EMPTY_VALUE,
  FormulaParseResult,
  RecalcResult,
  SerializedWorkbook,
  SerializedWorksheet,
  SpreadsheetMetadata,
  Workbook,
  WorkbookSnapshot,
  WorksheetData,
  WorksheetId,
  WorksheetSnapshot,
} from '../models/spreadsheet.types';
import { formatCellAddress, iterateRange, packCellKey, parseCellAddress } from '../utils/cell-address.util';
import { FormulaParser } from '../formula/formula-parser';
import { extractDependencies } from '../formula/formula-dependency-extractor';
import { FormulaEvaluator } from '../formula/formula-evaluator';
import { DependencyGraph } from '../graph/dependency-graph';
import { FunctionRegistry, RangeValue } from '../functions/function-registry';
import { ERROR_CIRCULAR, ERROR_GENERIC, ERROR_REF, isSpreadsheetError } from '../formula/spreadsheet-errors';
import { WorksheetStore } from '../storage/worksheet-store';
import { RelativeReferenceAdjuster } from './relative-reference-adjuster';

type EngineListener = (event: EngineEvent) => void;

export interface SpreadsheetEngine {
  subscribe(listener: EngineListener): () => void;
  getWorkbookSnapshot(): WorkbookSnapshot;
  getSheetSnapshot(sheetId?: WorksheetId): WorksheetSnapshot;
  getCell(sheetId: WorksheetId, address: string): CellSnapshot;
  setCellInput(sheetId: WorksheetId, address: string, input: string): EngineBatchResult;
  setCellStyle(sheetId: WorksheetId, address: string, styleId?: string): EngineBatchResult;
  pasteTsv(sheetId: WorksheetId, startAddress: string, tsv: string): EngineBatchResult;
  fillDown(sheetId: WorksheetId, sourceAddress: string, targetAddress: string): EngineBatchResult;
  recalculate(sheetId?: WorksheetId): RecalcResult;
  addSheet(name: string): WorksheetId;
  renameSheet(sheetId: WorksheetId, name: string): void;
  setActiveSheet(sheetId: WorksheetId): void;
  serialize(): SerializedWorkbook;
  load(serialized: SerializedWorkbook): void;
}

export class SpreadsheetEngineImpl implements SpreadsheetEngine {
  private readonly parser = new FormulaParser();
  private readonly evaluator = new FormulaEvaluator();
  private readonly graph = new DependencyGraph();
  private readonly functions = new FunctionRegistry();
  private readonly worksheetStore = new WorksheetStore();
  private readonly adjuster = new RelativeReferenceAdjuster();
  private readonly listeners = new Set<EngineListener>();

  private workbook: Workbook;

  constructor(seed?: SerializedWorkbook) {
    this.workbook = seed ? this.deserialize(seed) : createDefaultWorkbook();
    this.recalculate();
  }

  subscribe(listener: EngineListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getWorkbookSnapshot(): WorkbookSnapshot {
    return {
      workbookId: this.workbook.id,
      name: this.workbook.name,
      activeSheetId: this.workbook.activeSheetId,
      sheets: this.workbook.sheets.map((sheet) => this.toSheetSnapshot(sheet)),
    };
  }

  getSheetSnapshot(sheetId = this.workbook.activeSheetId): WorksheetSnapshot {
    return this.toSheetSnapshot(this.mustGetSheet(sheetId));
  }

  getCell(sheetId: WorksheetId, address: string): CellSnapshot {
    const sheet = this.mustGetSheet(sheetId);
    const { row, col } = parseCellAddress(address);
    return this.toCellSnapshot(this.worksheetStore.ensureCell(sheet, row, col));
  }

  setCellInput(sheetId: WorksheetId, address: string, input: string): EngineBatchResult {
    const sheet = this.mustGetSheet(sheetId);
    const coordinate = parseCellAddress(address);
    const nextCell = this.buildCell(sheetId, coordinate.row, coordinate.col, input);

    if (input.trim() === '' && !nextCell.styleId) {
      this.worksheetStore.removeCell(sheet, coordinate.row, coordinate.col);
      this.graph.removeNode(this.toNodeKey(sheetId, coordinate.row, coordinate.col));
    } else {
      this.worksheetStore.upsertCell(sheet, nextCell);
      this.graph.updateDependencies(
        this.toNodeKey(sheetId, coordinate.row, coordinate.col),
        this.expandDependencyKeys(sheetId, nextCell.references),
      );
    }

    const recalc = this.recalculate(sheetId, [this.toNodeKey(sheetId, coordinate.row, coordinate.col)]);
    this.emit({
      type: 'cellsChanged',
      sheetId,
      changedCells: [address, ...recalc.recalculated],
    });
    this.touchMetadata();
    return { changeCount: 1, recalc };
  }

  setCellStyle(sheetId: WorksheetId, address: string, styleId?: string): EngineBatchResult {
    const sheet = this.mustGetSheet(sheetId);
    const { row, col } = parseCellAddress(address);
    const existing = this.worksheetStore.ensureCell(sheet, row, col);
    existing.styleId = styleId;
    this.worksheetStore.upsertCell(sheet, existing);
    this.emit({ type: 'cellsChanged', sheetId, changedCells: [address] });
    return { changeCount: 1, recalc: { recalculated: [], cycles: [] } };
  }

  pasteTsv(sheetId: WorksheetId, startAddress: string, tsv: string): EngineBatchResult {
    const sheet = this.mustGetSheet(sheetId);
    const origin = parseCellAddress(startAddress);
    const rows = tsv.replace(/\r\n/g, '\n').split('\n').filter((line, index, all) => !(line === '' && index === all.length - 1));
    let changeCount = 0;
    const changedKeys = new Set<string>();

    rows.forEach((rowLine, rowOffset) => {
      rowLine.split('\t').forEach((value, colOffset) => {
        const row = origin.row + rowOffset;
        const col = origin.col + colOffset;
        const cell = this.buildCell(sheetId, row, col, value);
        this.worksheetStore.upsertCell(sheet, cell);
        this.graph.updateDependencies(this.toNodeKey(sheetId, row, col), this.expandDependencyKeys(sheetId, cell.references));
        changedKeys.add(this.toNodeKey(sheetId, row, col));
        changeCount += 1;
      });
    });

    const recalc = this.recalculate(sheetId, changedKeys);
    this.emit({
      type: 'cellsChanged',
      sheetId,
      changedCells: Array.from(changedKeys).map((node) => node.split('!')[1]),
    });
    this.touchMetadata();
    return { changeCount, recalc };
  }

  fillDown(sheetId: WorksheetId, sourceAddress: string, targetAddress: string): EngineBatchResult {
    const sheet = this.mustGetSheet(sheetId);
    const source = parseCellAddress(sourceAddress);
    const target = parseCellAddress(targetAddress);
    const sourceCell = this.worksheetStore.getCell(sheet, source.row, source.col);
    if (!sourceCell) {
      return { changeCount: 0, recalc: { recalculated: [], cycles: [] } };
    }

    let changeCount = 0;
    const changed = new Set<string>();
    for (const coordinate of iterateRange(source, target)) {
      if (coordinate.row === source.row && coordinate.col === source.col) {
        continue;
      }
      const nextInput =
        sourceCell.formula && coordinate.row >= source.row
          ? this.adjuster.adjustFormula(sourceCell.formula, coordinate.row - source.row, coordinate.col - source.col)
          : sourceCell.rawInput;
      const nextCell = this.buildCell(sheetId, coordinate.row, coordinate.col, nextInput);
      this.worksheetStore.upsertCell(sheet, nextCell);
      this.graph.updateDependencies(
        this.toNodeKey(sheetId, coordinate.row, coordinate.col),
        this.expandDependencyKeys(sheetId, nextCell.references),
      );
      changed.add(this.toNodeKey(sheetId, coordinate.row, coordinate.col));
      changeCount += 1;
    }

    const recalc = this.recalculate(sheetId, changed);
    this.emit({ type: 'cellsChanged', sheetId, changedCells: Array.from(changed) });
    this.touchMetadata();
    return { changeCount, recalc };
  }

  recalculate(sheetId = this.workbook.activeSheetId, initialNodes?: Iterable<string>): RecalcResult {
    const targetSheet = this.mustGetSheet(sheetId);
    const startNodes =
      initialNodes && Array.from(initialNodes).length > 0
        ? new Set(initialNodes)
        : new Set(this.worksheetStore.listCells(targetSheet).map((cell) => this.toNodeKey(sheetId, cell.row, cell.col)));

    for (const cell of this.worksheetStore.listCells(targetSheet)) {
      if (cell.volatile) {
        startNodes.add(this.toNodeKey(sheetId, cell.row, cell.col));
      }
    }

    const affected = this.graph.collectAffected(startNodes);
    const { order, cyclic } = this.graph.topologicallySort(affected);

    for (const node of order) {
      const [nodeSheetId, rowPart, colPart] = node.split(':');
      if (nodeSheetId !== sheetId) {
        continue;
      }
      const row = Number(rowPart);
      const col = Number(colPart);
      const sheet = this.mustGetSheet(nodeSheetId);
      const existing = this.worksheetStore.getCell(sheet, row, col);
      if (!existing) {
        continue;
      }
      this.evaluateCell(sheet, existing);
    }

    for (const node of cyclic) {
      const [nodeSheetId, rowPart, colPart] = node.split(':');
      if (nodeSheetId !== sheetId) {
        continue;
      }
      const row = Number(rowPart);
      const col = Number(colPart);
      const existing = this.worksheetStore.getCell(this.mustGetSheet(nodeSheetId), row, col);
      if (existing) {
        existing.value = ERROR_CIRCULAR();
        existing.display = existing.value.code;
      }
    }

    return {
      recalculated: order.map((node) => {
        const [, rowPart, colPart] = node.split(':');
        return formatCellAddress(Number(rowPart), Number(colPart));
      }),
      cycles: cyclic.map((node) => {
        const [, rowPart, colPart] = node.split(':');
        return formatCellAddress(Number(rowPart), Number(colPart));
      }),
    };
  }

  addSheet(name: string): WorksheetId {
    const id = `sheet-${crypto.randomUUID()}`;
    this.workbook.sheets.push(this.worksheetStore.createSheet(id, name));
    this.workbook.activeSheetId = id;
    this.emit({ type: 'sheetChanged', sheetId: id });
    return id;
  }

  renameSheet(sheetId: WorksheetId, name: string): void {
    this.mustGetSheet(sheetId).name = name;
    this.emit({ type: 'sheetChanged', sheetId });
  }

  setActiveSheet(sheetId: WorksheetId): void {
    this.workbook.activeSheetId = sheetId;
    this.emit({ type: 'sheetChanged', sheetId });
  }

  serialize(): SerializedWorkbook {
    return {
      id: this.workbook.id,
      name: this.workbook.name,
      activeSheetId: this.workbook.activeSheetId,
      metadata: this.workbook.metadata,
      namedRanges: this.workbook.namedRanges,
      styleTable: this.workbook.styleTable,
      sheets: this.workbook.sheets.map((sheet): SerializedWorksheet => ({
        id: sheet.id,
        name: sheet.name,
        rowCount: sheet.rowCount,
        colCount: sheet.colCount,
        cells: this.worksheetStore.listCells(sheet).map((cell) => ({
          row: cell.row,
          col: cell.col,
          rawInput: cell.rawInput,
          styleId: cell.styleId,
        })),
        rowMeta: Array.from(sheet.rowMeta.entries()),
        colMeta: Array.from(sheet.colMeta.entries()),
        merges: sheet.merges,
        frozenPane: sheet.frozenPane,
        filters: sheet.filters,
      })),
    };
  }

  load(serialized: SerializedWorkbook): void {
    this.workbook = this.deserialize(serialized);
    this.emit({ type: 'workbookLoaded', sheetId: this.workbook.activeSheetId });
  }

  private buildCell(sheetId: WorksheetId, row: number, col: number, input: string): CellRecord {
    const parsed = this.parseInput(sheetId, input);
    const base: CellRecord = {
      key: packCellKey(row, col),
      row,
      col,
      rawInput: input,
      formula: parsed.formula,
      ast: parsed.ast,
      value: EMPTY_VALUE,
      display: '',
      references: parsed.references,
      volatile: parsed.volatile,
      parseError: parsed.parseError,
    };

    if (parsed.parseError) {
      base.value = parsed.parseError;
      base.display = parsed.parseError.code;
      return base;
    }

    if (!parsed.ast) {
      base.value = parseScalarValue(input);
      base.display = formatDisplayValue(base.value);
    }

    return base;
  }

  private parseInput(sheetId: WorksheetId, input: string): FormulaParseResult {
    const trimmed = input.trim();
    if (!trimmed.startsWith('=')) {
      return {
        formula: '',
        ast: null,
        references: [],
        volatile: false,
        parseError: null,
      };
    }

    try {
      const ast = this.parser.parse(trimmed, sheetId);
      const { references, volatile } = extractDependencies(ast);
      return {
        formula: trimmed,
        ast,
        references,
        volatile,
        parseError: null,
      };
    } catch (error) {
      if (isSpreadsheetError(error)) {
        return {
          formula: trimmed,
          ast: null,
          references: [],
          volatile: false,
          parseError: error,
        };
      }

      return {
        formula: trimmed,
        ast: null,
        references: [],
        volatile: false,
        parseError: ERROR_GENERIC(error instanceof Error ? error.message : 'Invalid formula.'),
      };
    }
  }

  private evaluateCell(sheet: WorksheetData, cell: CellRecord): void {
    if (!cell.formula || !cell.ast) {
      if (!cell.parseError) {
        cell.value = parseScalarValue(cell.rawInput);
        cell.display = formatDisplayValue(cell.value);
      }
      return;
    }

    if (cell.parseError) {
      cell.value = cell.parseError;
      cell.display = cell.parseError.code;
      return;
    }

    const result = this.evaluator.evaluate(cell.ast, {
      currentSheetId: sheet.id,
      currentCell: { sheetId: sheet.id, row: cell.row, col: cell.col, rowAbsolute: false, colAbsolute: false },
      functionRegistry: this.functions,
      resolveCell: (reference) => {
        const targetSheet = this.mustGetSheet(reference.sheetId);
        return this.worksheetStore.getCell(targetSheet, reference.row, reference.col)?.value ?? EMPTY_VALUE;
      },
      resolveRange: (start, end): RangeValue => {
        const targetSheet = this.mustGetSheet(start.sheetId);
        const values: CellValue[][] = [];
        for (let row = Math.min(start.row, end.row); row <= Math.max(start.row, end.row); row += 1) {
          const rowValues: CellValue[] = [];
          for (let col = Math.min(start.col, end.col); col <= Math.max(start.col, end.col); col += 1) {
            rowValues.push(this.worksheetStore.getCell(targetSheet, row, col)?.value ?? EMPTY_VALUE);
          }
          values.push(rowValues);
        }
        return {
          kind: 'range',
          values,
          start,
          end,
        };
      },
    });

    if ('kind' in result && result.kind === 'range') {
      cell.value = { kind: 'array', values: result.values };
    } else {
      cell.value = result;
    }
    cell.display = formatDisplayValue(cell.value);
  }

  private deserialize(serialized: SerializedWorkbook): Workbook {
    const workbook: Workbook = {
      id: serialized.id,
      name: serialized.name,
      activeSheetId: serialized.activeSheetId,
      metadata: serialized.metadata,
      namedRanges: serialized.namedRanges,
      styleTable: serialized.styleTable,
      sheets: serialized.sheets.map((sheet) => ({
        id: sheet.id,
        name: sheet.name,
        rowCount: sheet.rowCount,
        colCount: sheet.colCount,
        cells: new Map<number, CellRecord>(),
        rowMeta: new Map(sheet.rowMeta),
        colMeta: new Map(sheet.colMeta),
        merges: sheet.merges,
        frozenPane: sheet.frozenPane,
        filters: sheet.filters,
      })),
    };

    for (const sheet of serialized.sheets) {
      const targetSheet = workbook.sheets.find((item) => item.id === sheet.id)!;
      for (const serializedCell of sheet.cells) {
        const cell = this.buildCell(sheet.id, serializedCell.row, serializedCell.col, serializedCell.rawInput);
        cell.styleId = serializedCell.styleId;
        targetSheet.cells.set(cell.key, cell);
        this.graph.updateDependencies(this.toNodeKey(sheet.id, cell.row, cell.col), this.expandDependencyKeys(sheet.id, cell.references));
      }
    }

    return workbook;
  }

  private toSheetSnapshot(sheet: WorksheetData): WorksheetSnapshot {
    return {
      id: sheet.id,
      name: sheet.name,
      rowCount: sheet.rowCount,
      colCount: sheet.colCount,
      cells: new Map(Array.from(sheet.cells.values()).map((cell) => [cell.key, this.toCellSnapshot(cell)])),
      rowMeta: new Map(sheet.rowMeta),
      colMeta: new Map(sheet.colMeta),
      frozenPane: sheet.frozenPane,
    };
  }

  private toCellSnapshot(cell: CellRecord): CellSnapshot {
    return {
      row: cell.row,
      col: cell.col,
      address: formatCellAddress(cell.row, cell.col),
      rawInput: cell.rawInput,
      display: cell.display,
      value: cell.value,
      formula: cell.formula,
      error: cell.parseError || (isSpreadsheetError(cell.value) ? cell.value : null),
      styleId: cell.styleId,
    };
  }

  private mustGetSheet(sheetId: WorksheetId): WorksheetData {
    const sheet = this.workbook.sheets.find((item) => item.id === sheetId);
    if (!sheet) {
      throw ERROR_REF(`Unknown sheet "${sheetId}".`);
    }
    return sheet;
  }

  private toNodeKey(sheetId: WorksheetId, row: number, col: number): string {
    return `${sheetId}:${row}:${col}`;
  }

  private expandDependencyKeys(sheetId: WorksheetId, references: ReadonlyArray<{ row: number; col: number }>): string[] {
    return references.map((reference) => this.toNodeKey(sheetId, reference.row, reference.col));
  }

  private emit(event: EngineEvent): void {
    this.listeners.forEach((listener) => listener(event));
  }

  private touchMetadata(): void {
    this.workbook.metadata.updatedAt = new Date().toISOString();
  }
}

function parseScalarValue(input: string): CellValue {
  const trimmed = input.trim();
  if (trimmed === '') {
    return EMPTY_VALUE;
  }

  if (/^(true|false)$/i.test(trimmed)) {
    return { kind: 'boolean', value: /^true$/i.test(trimmed) };
  }

  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return { kind: 'number', value: Number(trimmed) };
  }

  const isoDate = new Date(trimmed);
  if (!Number.isNaN(isoDate.getTime()) && (/^\d{4}-\d{2}-\d{2}/.test(trimmed) || /^\d{2}\.\d{2}\.\d{4}$/.test(trimmed))) {
    if (/^\d{2}\.\d{2}\.\d{4}$/.test(trimmed)) {
      const [day, month, year] = trimmed.split('.').map(Number);
      return { kind: 'date', epochMs: new Date(year, month - 1, day).getTime() };
    }
    return { kind: 'date', epochMs: isoDate.getTime() };
  }

  return { kind: 'string', value: input };
}

export function formatDisplayValue(value: CellValue): string {
  switch (value.kind) {
    case 'empty':
      return '';
    case 'string':
      return value.value;
    case 'number':
      return Number.isInteger(value.value) ? String(value.value) : value.value.toFixed(2).replace(/\.00$/, '');
    case 'boolean':
      return value.value ? 'TRUE' : 'FALSE';
    case 'date':
      return new Intl.DateTimeFormat('ru-RU').format(new Date(value.epochMs));
    case 'array':
      return value.values[0]?.[0] ? formatDisplayValue(value.values[0][0]) : '';
    case 'error':
      return value.code;
  }
}

function createDefaultWorkbook(): Workbook {
  const metadata: SpreadsheetMetadata = {
    version: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    locale: 'ru-RU',
  };

  const sheetId = `sheet-${crypto.randomUUID()}`;
  const store = new WorksheetStore();
  const sheet = store.createSheet(sheetId, 'Sheet1');

  return {
    id: `workbook-${crypto.randomUUID()}`,
    name: 'Spreadsheet Studio',
    sheets: [sheet],
    activeSheetId: sheetId,
    metadata,
    namedRanges: [],
    styleTable: {
      default: {
        textAlign: 'left',
        verticalAlign: 'middle',
        numberFormat: 'general',
      },
    },
  };
}

