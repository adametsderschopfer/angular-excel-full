import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Subject, debounceTime } from 'rxjs';
import {
  CellSnapshot,
  CellStylePatch,
  CURRENT_WORKBOOK_VERSION,
  SerializedWorkbook,
  WorkbookSummary,
} from '../../../core/spreadsheet/models/spreadsheet.types';
import { SpreadsheetEngine, SpreadsheetEngineImpl } from '../../../core/spreadsheet/engine/spreadsheet-engine';
import { CsvAdapter } from '../../../core/spreadsheet/io/csv.adapter';
import { IndexedDbWorkbookRepository } from '../../../core/spreadsheet/io/indexeddb-workbook.repository';
import { formatCellAddress } from '../../../core/spreadsheet/utils/cell-address.util';
import { SelectionModel } from '../state/selection-model';
import { GridViewportService } from './grid-viewport.service';
import { UndoRedoService } from './undo-redo.service';

@Injectable({ providedIn: 'root' })
export class SpreadsheetFacade {
  private readonly destroyRef = inject(DestroyRef);
  private readonly history = inject(UndoRedoService);
  private readonly viewport = inject(GridViewportService);
  private readonly repository = new IndexedDbWorkbookRepository();
  private readonly csv = new CsvAdapter();
  private readonly autosave$ = new Subject<SerializedWorkbook>();

  readonly selection = new SelectionModel();
  readonly engine = signal<SpreadsheetEngine>(new SpreadsheetEngineImpl());
  readonly summary = signal<WorkbookSummary>(this.engine().getWorkbookSummary());
  readonly revision = signal(0);
  readonly editing = signal(false);
  readonly editorValue = signal('');
  readonly isLoading = signal(false);
  readonly status = signal('Client-side spreadsheet engine ready');

  readonly activeSheet = computed(
    () => this.summary().sheets.find((sheet) => sheet.id === this.summary().activeSheetId) ?? this.summary().sheets[0],
  );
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

  constructor() {
    this.attachEngine(this.engine());
    this.autosave$.pipe(debounceTime(400)).subscribe((workbook) => {
      void this.repository.save(workbook);
    });
    this.destroyRef.onDestroy(() => this.autosave$.complete());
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
    if (extend) {
      this.selection.extendTo(row, col);
    } else {
      this.selection.setActive(row, col);
    }
    if (!this.editing()) {
      this.editorValue.set(this.cellAt(row, col).rawInput);
    }
  }

  selectRow(row: number): void {
    this.selection.selectRow(row, this.activeSheet().colCount);
    if (!this.editing()) {
      this.editorValue.set(this.cellAt(row, 0).rawInput);
    }
  }

  selectColumn(col: number): void {
    this.selection.selectColumn(col, this.activeSheet().rowCount);
    if (!this.editing()) {
      this.editorValue.set(this.cellAt(0, col).rawInput);
    }
  }

  selectAll(): void {
    this.selection.selectAll(this.activeSheet().rowCount, this.activeSheet().colCount);
    if (!this.editing()) {
      this.editorValue.set(this.cellAt(0, 0).rawInput);
    }
  }

  startEdit(seed?: string): void {
    this.editing.set(true);
    this.editorValue.set(seed ?? this.activeCell().rawInput);
  }

  updateEditorValue(value: string): void {
    this.editorValue.set(value);
  }

  cancelEdit(): void {
    this.editing.set(false);
    this.editorValue.set(this.activeCell().rawInput);
  }

  commitEditorValue(nextValue = this.editorValue()): void {
    const address = this.activeCellAddress();
    const before = this.engine().serialize();
    this.engine().setCellInput(this.activeSheet().id, address, nextValue);
    const after = this.engine().serialize();
    this.history.record({
      label: `Изменение ${address}`,
      undo: () => this.restore(before, false),
      redo: () => this.restore(after, false),
    });
    this.editing.set(false);
    this.refreshSummary();
  }

  moveSelection(rowDelta: number, colDelta: number, extend = false): void {
    this.selection.move(rowDelta, colDelta, this.activeSheet().rowCount, this.activeSheet().colCount, extend);
    if (!this.editing()) {
      this.editorValue.set(this.activeCell().rawInput);
    }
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
    this.restore(this.csv.import(await file.text(), this.activeSheet().id));
    this.status.set(`CSV импортирован: ${file.name}`);
  }

  async importXlsx(file: File): Promise<void> {
    const xlsx = await this.loadXlsxAdapter();
    this.restore(xlsx.import(await file.arrayBuffer()));
    this.status.set(`XLSX импортирован: ${file.name}`);
  }

  async saveNow(): Promise<void> {
    await this.repository.save(this.engine().serialize());
    this.status.set('Workbook сохранён в IndexedDB');
  }

  setActiveSheet(sheetId: string): void {
    this.engine().setActiveSheet(sheetId);
    this.refreshSummary(false);
  }

  addSheet(): void {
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
      this.status.set('Восстановлено из IndexedDB');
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
    }
    if (autosave) {
      this.autosave$.next(this.engine().serialize());
    }
  }

  private restore(workbook: SerializedWorkbook, autosave = true): void {
    this.engine().load(workbook);
    this.refreshSummary(autosave);
  }

  private async loadXlsxAdapter() {
    const module = await import('../../../core/spreadsheet/io/xlsx.adapter');
    return new module.XlsxAdapter();
  }
}
