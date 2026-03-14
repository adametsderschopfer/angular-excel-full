export type WorkbookId = string;
export type WorksheetId = string;
export type StyleId = string;
export type PackedCellKey = number;
export const CURRENT_WORKBOOK_VERSION = 2;

export interface SpreadsheetMetadata {
  version: number;
  createdAt: string;
  updatedAt: string;
  locale: string;
}

export interface Workbook {
  id: WorkbookId;
  name: string;
  sheets: WorksheetData[];
  activeSheetId: WorksheetId;
  metadata: SpreadsheetMetadata;
  namedRanges: NamedRange[];
  styleTable: Record<StyleId, CellStyle>;
}

export interface NamedRange {
  id: string;
  name: string;
  sheetId: WorksheetId;
  start: CellCoordinate;
  end: CellCoordinate;
}

export interface WorksheetData {
  id: WorksheetId;
  name: string;
  rowCount: number;
  colCount: number;
  cells: Map<PackedCellKey, CellRecord>;
  rowIndex: Map<number, Map<number, CellRecord>>;
  rowMeta: Map<number, RowMeta>;
  colMeta: Map<number, ColMeta>;
  merges: MergeRange[];
  frozenPane?: FrozenPane;
  filters: FilterDefinition[];
}

export interface CellCoordinate {
  row: number;
  col: number;
}

export interface CellReference extends CellCoordinate {
  sheetId: WorksheetId;
  rowAbsolute: boolean;
  colAbsolute: boolean;
}

export interface RangeReference {
  sheetId: WorksheetId;
  start: CellReference;
  end: CellReference;
}

export interface FormulaParseResult {
  formula: string;
  ast: import('../formula/formula-ast').FormulaAstNode | null;
  references: CellReference[];
  ranges: RangeReference[];
  volatile: boolean;
  parseError: SpreadsheetErrorValue | null;
}

export type CellValue =
  | EmptyValue
  | StringValue
  | NumberValue
  | BooleanValue
  | DateValue
  | ArrayValue
  | SpreadsheetErrorValue;

export interface EmptyValue {
  kind: 'empty';
}

export interface StringValue {
  kind: 'string';
  value: string;
}

export interface NumberValue {
  kind: 'number';
  value: number;
}

export interface BooleanValue {
  kind: 'boolean';
  value: boolean;
}

export interface DateValue {
  kind: 'date';
  epochMs: number;
}

export interface ArrayValue {
  kind: 'array';
  values: CellValue[][];
}

export interface SpreadsheetErrorValue {
  kind: 'error';
  code: SpreadsheetErrorCode;
  message: string;
}

export type SpreadsheetErrorCode =
  | '#DIV/0!'
  | '#VALUE!'
  | '#REF!'
  | '#NAME?'
  | '#CIRCULAR!'
  | '#N/A'
  | '#ERROR!';

export interface CellRecord {
  key: PackedCellKey;
  row: number;
  col: number;
  rawInput: string;
  formula: string | null;
  ast: import('../formula/formula-ast').FormulaAstNode | null;
  value: CellValue;
  display: string;
  references: CellReference[];
  volatile: boolean;
  parseError: SpreadsheetErrorValue | null;
  styleId?: StyleId;
}

export interface RowMeta {
  height?: number;
  hidden?: boolean;
}

export interface ColMeta {
  width?: number;
  hidden?: boolean;
}

export interface MergeRange {
  start: CellCoordinate;
  end: CellCoordinate;
}

export interface FrozenPane {
  rows: number;
  cols: number;
}

export interface FilterDefinition {
  range: {
    start: CellCoordinate;
    end: CellCoordinate;
  };
  columnFilters: Array<{
    column: number;
    operator: 'contains' | 'equals' | 'gt' | 'lt';
    value: string | number | boolean;
  }>;
}

export interface SerializedWorkbook {
  id: WorkbookId;
  name: string;
  activeSheetId: WorksheetId;
  metadata: SpreadsheetMetadata;
  namedRanges: NamedRange[];
  styleTable: Record<StyleId, CellStyle>;
  sheets: SerializedWorksheet[];
}

export interface SerializedWorksheet {
  id: WorksheetId;
  name: string;
  rowCount: number;
  colCount: number;
  cells: SerializedCellRecord[];
  rowMeta: Array<[number, RowMeta]>;
  colMeta: Array<[number, ColMeta]>;
  merges: MergeRange[];
  frozenPane?: FrozenPane;
  filters: FilterDefinition[];
}

export interface SerializedCellRecord {
  row: number;
  col: number;
  rawInput: string;
  styleId?: StyleId;
}

export interface CellStyle {
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  italic?: boolean;
  underline?: boolean;
  wrapText?: boolean;
  textAlign?: 'left' | 'center' | 'right';
  verticalAlign?: 'top' | 'middle' | 'bottom';
  color?: string;
  backgroundColor?: string;
  border?: {
    top?: string;
    right?: string;
    bottom?: string;
    left?: string;
  };
  numberFormat?: 'general' | 'integer' | 'decimal' | 'percent' | 'currency' | 'date';
}

export interface EngineEvent {
  type: 'cellsChanged' | 'sheetChanged' | 'workbookLoaded' | 'historyApplied';
  sheetId?: WorksheetId;
  changedCells?: string[];
}

export interface RecalcResult {
  recalculated: string[];
  cycles: string[];
}

export interface EngineBatchResult {
  changeCount: number;
  recalc: RecalcResult;
}

export interface CellSnapshot {
  row: number;
  col: number;
  address: string;
  rawInput: string;
  display: string;
  value: CellValue;
  formula: string | null;
  error: SpreadsheetErrorValue | null;
  styleId?: StyleId;
  style: CellStyle;
}

export interface WorksheetSnapshot {
  id: WorksheetId;
  name: string;
  rowCount: number;
  colCount: number;
  cells: Map<PackedCellKey, CellSnapshot>;
  rowMeta: Map<number, RowMeta>;
  colMeta: Map<number, ColMeta>;
  frozenPane?: FrozenPane;
}

export interface WorkbookSnapshot {
  workbookId: WorkbookId;
  name: string;
  activeSheetId: WorksheetId;
  sheets: WorksheetSnapshot[];
}

export interface WorksheetSummary {
  id: WorksheetId;
  name: string;
  rowCount: number;
  colCount: number;
  frozenPane?: FrozenPane;
}

export interface WorkbookSummary {
  workbookId: WorkbookId;
  name: string;
  activeSheetId: WorksheetId;
  sheets: WorksheetSummary[];
}

export const EMPTY_VALUE: EmptyValue = Object.freeze({ kind: 'empty' });

export type CellStylePatch = Partial<CellStyle>;
