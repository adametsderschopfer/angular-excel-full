import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { Subject, debounceTime } from 'rxjs';
import {
  CellSnapshot,
  CellStylePatch,
  CURRENT_WORKBOOK_VERSION,
  SerializedWorkbook,
  WorkbookSummary,
  WorksheetId,
} from '../../../core/spreadsheet/models/spreadsheet.types';
import { SpreadsheetEngine, SpreadsheetEngineImpl } from '../../../core/spreadsheet/engine/spreadsheet-engine';
import { CsvAdapter } from '../../../core/spreadsheet/io/csv.adapter';
import { IndexedDbWorkbookRepository } from '../../../core/spreadsheet/io/indexeddb-workbook.repository';
import { formatCellAddress } from '../../../core/spreadsheet/utils/cell-address.util';
import { SelectionModel } from '../state/selection-model';
import {
  FunctionSuggestion,
  applyFunctionSuggestion,
  buildFunctionSuggestions,
} from '../utils/function-autocomplete.util';
import { GridViewportService } from './grid-viewport.service';
import { UndoRedoService } from './undo-redo.service';

interface EditTarget {
  sheetId: WorksheetId;
  row: number;
  col: number;
}

type EditingSurface = 'grid' | 'formula';

@Injectable({ providedIn: 'root' })
export class SpreadsheetFacade {
  private readonly destroyRef = inject(DestroyRef);
  private readonly history = inject(UndoRedoService);
  private readonly viewport = inject(GridViewportService);
  private readonly repository = new IndexedDbWorkbookRepository();
  private readonly csv = new CsvAdapter();
  private readonly autosave$ = new Subject<SerializedWorkbook>();
  private statusResetHandle: number | null = null;

  readonly selection = new SelectionModel();
  readonly engine = signal<SpreadsheetEngine>(new SpreadsheetEngineImpl());
  readonly summary = signal<WorkbookSummary>(this.engine().getWorkbookSummary());
  readonly revision = signal(0);
  readonly editing = signal(false);
  readonly editingSurface = signal<EditingSurface>('grid');
  readonly editorValue = signal('');
  readonly editorCursor = signal(0);
  readonly editTarget = signal<EditTarget | null>(null);
  readonly activeFunctionSuggestionIndex = signal(0);
  readonly isLoading = signal(false);
  readonly status = signal('');

  readonly activeSheet = computed(
    () => this.summary().sheets.find((sheet) => sheet.id === this.summary().activeSheetId) ?? this.summary().sheets[0],
  );
  readonly canUndo = computed(() => this.history.canUndo());
  readonly canRedo = computed(() => this.history.canRedo());
  readonly activeCellAddress = computed(() => {
    const active = this.selection.activeCell();
    return formatCellAddress(active.row, active.col);
  });
  readonly activeCell = computed(() => {
    this.revision();
    const active = this.selection.activeCell();
    return this.engine().getCellByCoords(this.activeSheet().id, active.row, active.col);
  });
  readonly activeCellStyle = computed(() => this.activeCell().style);
  readonly functionSuggestions = computed<FunctionSuggestion[]>(() =>
    buildFunctionSuggestions(this.editorValue(), this.editorCursor(), this.engine().listFunctions()),
  );

  constructor() {
    this.attachEngine(this.engine());
    this.autosave$.pipe(debounceTime(400)).subscribe((workbook) => {
      void this.repository.save(workbook);
    });
    this.destroyRef.onDestroy(() => {
      this.autosave$.complete();
      if (this.statusResetHandle !== null) {
        window.clearTimeout(this.statusResetHandle);
      }
    });
    this.syncFunctionSuggestionSelection();
    void this.bootstrap();
  }

  cellAt(row: number, col: number): CellSnapshot {
    this.revision();
    return this.engine().getCellByCoords(this.activeSheet().id, row, col);
  }

  getVisibleCells(startRow: number, endRow: number, startCol: number, endCol: number): CellSnapshot[] {
    this.revision();
    return this.engine().getVisibleStoredCellSnapshots(this.activeSheet().id, startRow, endRow, startCol, endCol);
  }

  selectCell(row: number, col: number, extend = false): void {
    this.commitPendingEditIfNeeded();
    if (extend) {
      this.selection.extendTo(row, col);
    } else {
      this.selection.setActive(row, col);
    }
    if (!this.editing()) {
      this.editorValue.set(this.cellAt(row, col).rawInput);
      this.editorCursor.set(this.editorValue().length);
    }
  }

  selectRow(row: number): void {
    this.commitPendingEditIfNeeded();
    this.selection.selectRow(row, this.activeSheet().colCount);
    if (!this.editing()) {
      this.editorValue.set(this.cellAt(row, 0).rawInput);
      this.editorCursor.set(this.editorValue().length);
    }
  }

  selectColumn(col: number): void {
    this.commitPendingEditIfNeeded();
    this.selection.selectColumn(col, this.activeSheet().rowCount);
    if (!this.editing()) {
      this.editorValue.set(this.cellAt(0, col).rawInput);
      this.editorCursor.set(this.editorValue().length);
    }
  }

  selectAll(): void {
    this.commitPendingEditIfNeeded();
    this.selection.selectAll(this.activeSheet().rowCount, this.activeSheet().colCount);
    if (!this.editing()) {
      this.editorValue.set(this.cellAt(0, 0).rawInput);
      this.editorCursor.set(this.editorValue().length);
    }
  }

  startEdit(seed?: string, surface: EditingSurface = 'grid'): void {
    const active = this.selection.activeCell();
    const currentTarget = this.editTarget();
    if (
      this.editing() &&
      currentTarget &&
      currentTarget.sheetId === this.activeSheet().id &&
      currentTarget.row === active.row &&
      currentTarget.col === active.col &&
      this.editingSurface() === surface &&
      seed === undefined
    ) {
      return;
    }

    this.editing.set(true);
    this.editingSurface.set(surface);
    this.editTarget.set({
      sheetId: this.activeSheet().id,
      row: active.row,
      col: active.col,
    });
    const nextValue = seed ?? this.activeCell().rawInput;
    this.editorValue.set(nextValue);
    this.editorCursor.set(nextValue.length);
  }

  updateEditorValue(value: string, cursor = value.length): void {
    this.editorValue.set(value);
    this.editorCursor.set(cursor);
    this.activeFunctionSuggestionIndex.set(0);
  }

  updateEditorCursor(cursor: number): void {
    this.editorCursor.set(cursor);
  }

  cancelEdit(): void {
    this.editing.set(false);
    this.editingSurface.set('grid');
    this.editTarget.set(null);
    this.editorValue.set(this.activeCell().rawInput);
    this.editorCursor.set(this.editorValue().length);
  }

  commitEditorValue(nextValue = this.editorValue()): void {
    if (!this.editing() && !this.editTarget()) {
      return;
    }

    const target = this.editTarget() ?? {
      sheetId: this.activeSheet().id,
      row: this.selection.activeCell().row,
      col: this.selection.activeCell().col,
    };
    const address = formatCellAddress(target.row, target.col);
    const before = this.engine().serialize();
    this.engine().setCellInput(target.sheetId, address, nextValue);
    const after = this.engine().serialize();
    this.history.record({
      label: `Изменение ${address}`,
      undo: () => this.restore(before, false),
      redo: () => this.restore(after, false),
    });
    this.editing.set(false);
    this.editingSurface.set('grid');
    this.editTarget.set(null);
    this.editorCursor.set(nextValue.length);
    this.activeFunctionSuggestionIndex.set(0);
    this.refreshSummary();
  }

  moveSelection(rowDelta: number, colDelta: number, extend = false): void {
    this.commitPendingEditIfNeeded();
    this.selection.move(rowDelta, colDelta, this.activeSheet().rowCount, this.activeSheet().colCount, extend);
    if (!this.editing()) {
      this.editorValue.set(this.activeCell().rawInput);
      this.editorCursor.set(this.editorValue().length);
    }
  }

  moveFunctionSuggestion(delta: number): boolean {
    const suggestions = this.functionSuggestions();
    if (suggestions.length === 0) {
      return false;
    }

    const nextIndex = (this.activeFunctionSuggestionIndex() + delta + suggestions.length) % suggestions.length;
    this.activeFunctionSuggestionIndex.set(nextIndex);
    return true;
  }

  applyFunctionSuggestionByIndex(index = this.activeFunctionSuggestionIndex()): number | null {
    const suggestion = this.functionSuggestions()[index];
    if (!suggestion) {
      return null;
    }

    const applied = applyFunctionSuggestion(this.editorValue(), this.editorCursor(), suggestion.name);
    if (!applied) {
      return null;
    }

    this.editorValue.set(applied.value);
    this.editorCursor.set(applied.cursor);
    this.activeFunctionSuggestionIndex.set(0);
    return applied.cursor;
  }

  createWorkbook(): void {
    this.commitPendingEditIfNeeded();
    const engine = new SpreadsheetEngineImpl();
    const freshWorkbook = engine.serialize();
    freshWorkbook.name = `Workbook ${new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
    this.history.clear();
    this.editing.set(false);
    this.editingSurface.set('grid');
    this.editTarget.set(null);
    this.editorValue.set('');
    this.editorCursor.set(0);
    this.activeFunctionSuggestionIndex.set(0);
    this.selection.setActive(0, 0);
    this.restore(freshWorkbook);
    this.flashStatus('Создана новая таблица');
  }

  copySelectionAsTsv(): string {
    const range = this.selection.normalized();
    const lines: string[] = [];
    for (let row = range.startRow; row <= range.endRow; row += 1) {
      const values: string[] = [];
      for (let col = range.startCol; col <= range.endCol; col += 1) {
        values.push(this.cellAt(row, col).rawInput);
      }
      lines.push(values.join('\t'));
    }
    return lines.join('\n');
  }

  async copySelectionToClipboard(): Promise<void> {
    this.commitPendingEditIfNeeded();
    const text = this.copySelectionAsTsv();
    await navigator.clipboard.writeText(text).catch(() => undefined);
    this.flashStatus('Диапазон скопирован');
  }

  async cutSelectionToClipboard(): Promise<void> {
    await this.copySelectionToClipboard();
    this.clearSelectionContents();
    this.flashStatus('Диапазон вырезан');
  }

  async pasteFromClipboard(): Promise<void> {
    this.commitPendingEditIfNeeded();
    const text = await navigator.clipboard.readText().catch(() => '');
    if (!text) {
      return;
    }
    this.pasteTsv(text);
    this.flashStatus('Данные вставлены из буфера');
  }

  applyStyleToSelection(patch: CellStylePatch): void {
    const range = this.selection.normalized();
    const before = this.engine().serialize();
    this.engine().applyStyleToRange(
      this.activeSheet().id,
      formatCellAddress(range.startRow, range.startCol),
      formatCellAddress(range.endRow, range.endCol),
      patch,
    );
    const after = this.engine().serialize();
    this.history.record({
      label: 'Форматирование диапазона',
      undo: () => this.restore(before, false),
      redo: () => this.restore(after, false),
    });
    this.refreshSummary();
  }

  clearSelectionContents(): void {
    const range = this.selection.normalized();
    const before = this.engine().serialize();
    this.engine().clearRangeContents(
      this.activeSheet().id,
      formatCellAddress(range.startRow, range.startCol),
      formatCellAddress(range.endRow, range.endCol),
    );
    const after = this.engine().serialize();
    this.history.record({
      label: 'Очистка диапазона',
      undo: () => this.restore(before, false),
      redo: () => this.restore(after, false),
    });
    this.refreshSummary();
  }

  clearSelectionFormats(): void {
    const range = this.selection.normalized();
    const before = this.engine().serialize();
    this.engine().clearRangeStyles(
      this.activeSheet().id,
      formatCellAddress(range.startRow, range.startCol),
      formatCellAddress(range.endRow, range.endCol),
    );
    const after = this.engine().serialize();
    this.history.record({
      label: 'Очистка форматов',
      undo: () => this.restore(before, false),
      redo: () => this.restore(after, false),
    });
    this.refreshSummary();
  }

  clearSelectionAll(): void {
    const range = this.selection.normalized();
    const before = this.engine().serialize();
    this.engine().clearRangeContents(
      this.activeSheet().id,
      formatCellAddress(range.startRow, range.startCol),
      formatCellAddress(range.endRow, range.endCol),
    );
    this.engine().clearRangeStyles(
      this.activeSheet().id,
      formatCellAddress(range.startRow, range.startCol),
      formatCellAddress(range.endRow, range.endCol),
    );
    const after = this.engine().serialize();
    this.history.record({
      label: 'Полная очистка диапазона',
      undo: () => this.restore(before, false),
      redo: () => this.restore(after, false),
    });
    this.refreshSummary();
  }

  autofillSelectionTo(row: number, col: number): void {
    const range = this.selection.normalized();
    const before = this.engine().serialize();
    this.engine().autofillRange(
      this.activeSheet().id,
      formatCellAddress(range.startRow, range.startCol),
      formatCellAddress(range.endRow, range.endCol),
      formatCellAddress(row, col),
    );
    const after = this.engine().serialize();
    this.history.record({
      label: 'Автозаполнение диапазона',
      undo: () => this.restore(before, false),
      redo: () => this.restore(after, false),
    });
    this.refreshSummary();
  }

  resizeColumn(column: number, width: number): void {
    const before = this.engine().serialize();
    this.engine().resizeColumn(this.activeSheet().id, column, width);
    const after = this.engine().serialize();
    this.history.record({
      label: 'Изменение ширины колонки',
      undo: () => this.restore(before, false),
      redo: () => this.restore(after, false),
    });
    this.refreshSummary(false);
  }

  resizeRow(row: number, height: number): void {
    const before = this.engine().serialize();
    this.engine().resizeRow(this.activeSheet().id, row, height);
    const after = this.engine().serialize();
    this.history.record({
      label: 'Изменение высоты строки',
      undo: () => this.restore(before, false),
      redo: () => this.restore(after, false),
    });
    this.refreshSummary(false);
  }

  pasteTsv(tsv: string): void {
    const before = this.engine().serialize();
    this.engine().pasteTsv(this.activeSheet().id, this.activeCellAddress(), tsv);
    const after = this.engine().serialize();
    this.history.record({
      label: `Вставка ${this.activeCellAddress()}`,
      undo: () => this.restore(before, false),
      redo: () => this.restore(after, false),
    });
    this.refreshSummary();
  }

  fillSelectionDown(): void {
    const range = this.selection.normalized();
    const before = this.engine().serialize();
    this.engine().fillDown(
      this.activeSheet().id,
      formatCellAddress(range.startRow, range.startCol),
      formatCellAddress(range.endRow, range.endCol),
    );
    const after = this.engine().serialize();
    this.history.record({
      label: 'Автозаполнение',
      undo: () => this.restore(before, false),
      redo: () => this.restore(after, false),
    });
    this.refreshSummary();
  }

  undo(): void {
    this.history.undo();
    this.refreshSummary(false);
  }

  redo(): void {
    this.history.redo();
    this.refreshSummary(false);
  }

  exportCsv(): Blob {
    return new Blob([this.csv.export(this.engine().serialize(), this.activeSheet().id)], {
      type: 'text/csv;charset=utf-8',
    });
  }

  async exportXlsx(): Promise<Blob> {
    const xlsx = await this.loadXlsxAdapter();
    const buffer = xlsx.export(this.engine().serialize());
    return new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
  }

  async importCsv(file: File): Promise<void> {
    this.commitPendingEditIfNeeded();
    this.restore(this.csv.import(await file.text()));
    this.flashStatus(`CSV импортирован: ${file.name}`);
  }

  async importXlsx(file: File): Promise<void> {
    this.commitPendingEditIfNeeded();
    const xlsx = await this.loadXlsxAdapter();
    this.restore(xlsx.import(await file.arrayBuffer()));
    this.flashStatus(`XLSX импортирован: ${file.name}`);
  }

  async saveNow(): Promise<void> {
    this.commitPendingEditIfNeeded();
    await this.repository.save(this.engine().serialize());
    this.flashStatus('Таблица сохранена');
  }

  setActiveSheet(sheetId: string): void {
    this.commitPendingEditIfNeeded();
    this.engine().setActiveSheet(sheetId);
    this.refreshSummary(false);
  }

  addSheet(): void {
    this.commitPendingEditIfNeeded();
    const id = this.engine().addSheet(`Sheet${this.summary().sheets.length + 1}`);
    this.refreshSummary();
    this.setActiveSheet(id);
  }

  private async bootstrap(): Promise<void> {
    this.isLoading.set(true);
    const workbooks = await this.repository.list();
    const compatibleWorkbook = workbooks
      .filter((workbook) => workbook.metadata.version === CURRENT_WORKBOOK_VERSION)
      .sort((left, right) => right.metadata.updatedAt.localeCompare(left.metadata.updatedAt))[0];

    if (compatibleWorkbook) {
      this.restore(compatibleWorkbook, false);
    } else {
      this.seedDemoData();
      this.refreshSummary();
    }
    this.isLoading.set(false);
  }

  private seedDemoData(): void {
    const sheetId = this.summary().activeSheetId;
    const engine = this.engine();
    engine.setCellInput(sheetId, 'A1', 'Product');
    engine.setCellInput(sheetId, 'B1', 'Q1');
    engine.setCellInput(sheetId, 'C1', 'Q2');
    engine.setCellInput(sheetId, 'D1', 'Growth');
    engine.setCellInput(sheetId, 'A2', 'North');
    engine.setCellInput(sheetId, 'B2', '120');
    engine.setCellInput(sheetId, 'C2', '145');
    engine.setCellInput(sheetId, 'D2', '=C2-B2');
    engine.setCellInput(sheetId, 'A3', 'South');
    engine.setCellInput(sheetId, 'B3', '98');
    engine.setCellInput(sheetId, 'C3', '121');
    engine.setCellInput(sheetId, 'D3', '=C3-B3');
    engine.setCellInput(sheetId, 'A5', 'Total');
    engine.setCellInput(sheetId, 'B5', '=SUM(B2:B3)');
    engine.setCellInput(sheetId, 'C5', '=SUM(C2:C3)');
    engine.setCellInput(sheetId, 'D5', '=SUM(D2:D3)');
    engine.setCellInput(sheetId, 'F1', 'Try formulas');
    engine.setCellInput(sheetId, 'F2', '=AVERAGE(B2:C3)');
    engine.setCellInput(sheetId, 'F3', '=IF(D5>40,"big","small")');
  }

  private attachEngine(engine: SpreadsheetEngine): void {
    engine.subscribe((event) => {
      if (event.type === 'sheetChanged' || event.type === 'workbookLoaded') {
        this.refreshSummary(false);
        return;
      }
      this.revision.update((value) => value + 1);
    });
  }

  private refreshSummary(autosave = true): void {
    this.summary.set(this.engine().getWorkbookSummary());
    const sheetSnapshot = this.engine().getSheetSnapshot(this.summary().activeSheetId);
    this.viewport.loadSheetMetrics(sheetSnapshot.rowMeta, sheetSnapshot.colMeta);
    this.revision.update((value) => value + 1);
    if (!this.editing()) {
      this.editorValue.set(this.activeCell().rawInput);
      this.editorCursor.set(this.editorValue().length);
    }
    if (autosave) {
      this.autosave$.next(this.engine().serialize());
    }
  }

  private restore(workbook: SerializedWorkbook, autosave = true): void {
    this.engine().load(workbook);
    this.refreshSummary(autosave);
  }

  private flashStatus(message: string, duration = 2400): void {
    this.status.set(message);
    if (this.statusResetHandle !== null) {
      window.clearTimeout(this.statusResetHandle);
    }
    this.statusResetHandle = window.setTimeout(() => {
      this.status.set('');
      this.statusResetHandle = null;
    }, duration);
  }

  private async loadXlsxAdapter() {
    const module = await import('../../../core/spreadsheet/io/xlsx.adapter');
    return new module.XlsxAdapter();
  }

  private commitPendingEditIfNeeded(): void {
    if (this.editing()) {
      this.commitEditorValue();
    }
  }

  private syncFunctionSuggestionSelection(): void {
    effect(() => {
      const suggestions = this.functionSuggestions();
      const nextIndex = Math.min(this.activeFunctionSuggestionIndex(), Math.max(0, suggestions.length - 1));
      if (nextIndex !== this.activeFunctionSuggestionIndex()) {
        this.activeFunctionSuggestionIndex.set(nextIndex);
      }
    });
  }
}
