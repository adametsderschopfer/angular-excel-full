import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent, Subscription } from 'rxjs';
import { columnIndexToLabel } from '../../../core/spreadsheet/utils/cell-address.util';
import { FunctionSuggestionsComponent } from './function-suggestions.component';
import { GridViewportService } from '../services/grid-viewport.service';
import { SpreadsheetFacade } from '../services/spreadsheet.facade';

type DragMode = 'selection' | 'fill' | 'col-resize' | 'row-resize' | null;

@Component({
  selector: 'app-spreadsheet-grid',
  imports: [FunctionSuggestionsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'grid-shell',
    tabindex: '0',
    '(keydown)': 'onKeydown($event)',
    '(copy)': 'onCopy($event)',
    '(paste)': 'onPaste($event)',
  },
  template: `
    <div class="grid-root">
      <button type="button" class="corner" title="Select all" (click)="selectAll()"></button>

      <div class="column-headers">
        @for (col of visibleCols(); track col) {
          <div
            class="col-header"
            [class.col-header--active]="isColumnSelected(col)"
            [style.left.px]="columnHeaderLeft(col)"
            [style.width.px]="viewportState.getColWidth(col)"
            (mousedown)="onColumnHeaderMouseDown(col, $event)"
          >
            <span>{{ columnLabel(col) }}</span>
            <button
              type="button"
              class="resize-handle resize-handle--col"
              (mousedown)="startColumnResize(col, $event)"
            ></button>
          </div>
        }
      </div>

      <div class="row-headers">
        @for (row of visibleRows(); track row) {
          <div
            class="row-header"
            [class.row-header--active]="isRowSelected(row)"
            [style.top.px]="rowHeaderTop(row)"
            [style.height.px]="viewportState.getRowHeight(row)"
            (mousedown)="onRowHeaderMouseDown(row, $event)"
          >
            <span>{{ row + 1 }}</span>
            <button
              type="button"
              class="resize-handle resize-handle--row"
              (mousedown)="startRowResize(row, $event)"
            ></button>
          </div>
        }
      </div>

      <div #viewport class="grid-scroll-host" (scroll)="onScroll($event)">
        <div
          #dataLayer
          class="grid-canvas"
          role="grid"
          [style.width.px]="viewportState.contentWidth()"
          [style.height.px]="viewportState.contentHeight()"
          (mousedown)="startSelectionDrag($event)"
          (dblclick)="onGridDoubleClick($event)"
        >
          @for (line of verticalGridLines(); track line.key) {
            <div class="grid-line grid-line--v" [style.left.px]="line.offset"></div>
          }

          @for (line of horizontalGridLines(); track line.key) {
            <div class="grid-line grid-line--h" [style.top.px]="line.offset"></div>
          }

          <div
            class="selection selection--range"
            [style.top.px]="selectionTop()"
            [style.left.px]="selectionLeft()"
            [style.width.px]="selectionWidth()"
            [style.height.px]="selectionHeight()"
          ></div>

          @if (fillPreviewBounds(); as preview) {
            <div
              class="selection selection--preview"
              [style.top.px]="preview.top"
              [style.left.px]="preview.left"
              [style.width.px]="preview.width"
              [style.height.px]="preview.height"
            ></div>
          }

          <div
            class="selection selection--active"
            [style.top.px]="activeTop()"
            [style.left.px]="activeLeft()"
            [style.width.px]="activeWidth()"
            [style.height.px]="activeHeight()"
          ></div>

          <button
            type="button"
            class="fill-handle"
            [style.top.px]="fillHandleTop()"
            [style.left.px]="fillHandleLeft()"
            (mousedown)="startFillDrag($event)"
          ></button>

          @for (cell of visibleCells(); track cell.key) {
            <div
              class="cell-content"
              [class.cell-content--error]="cell.display.startsWith('#')"
              [style.top.px]="viewportState.rowOffset(cell.row)"
              [style.left.px]="viewportState.colOffset(cell.col)"
              [style.width.px]="viewportState.getColWidth(cell.col) - 1"
              [style.height.px]="viewportState.getRowHeight(cell.row) - 1"
              [style.font-weight]="cell.style.fontWeight ?? 'normal'"
              [style.font-style]="cell.style.italic ? 'italic' : 'normal'"
              [style.text-decoration]="cell.style.underline ? 'underline' : 'none'"
              [style.text-align]="cell.style.textAlign ?? 'left'"
              [style.align-items]="cell.style.verticalAlign === 'top' ? 'flex-start' : cell.style.verticalAlign === 'bottom' ? 'flex-end' : 'center'"
              [style.color]="cell.style.color ?? '#111111'"
              [style.background]="cell.style.backgroundColor ?? 'transparent'"
              [style.font-size.px]="cell.style.fontSize ?? 12"
              [style.font-family]="cell.style.fontFamily ?? 'Aptos, Segoe UI, sans-serif'"
              [style.white-space]="cell.style.wrapText ? 'normal' : 'nowrap'"
              [style.overflow-wrap]="cell.style.wrapText ? 'anywhere' : 'normal'"
              [style.border-top]="cell.style.border?.top ?? '0'"
              [style.border-right]="cell.style.border?.right ?? '0'"
              [style.border-bottom]="cell.style.border?.bottom ?? '0'"
              [style.border-left]="cell.style.border?.left ?? '0'"
            >
              {{ cell.display }}
            </div>
          }

          @if (facade.editing() && facade.editingSurface() === 'grid') {
            <div
              class="cell-editor-wrap"
              [style.top.px]="activeTop()"
              [style.left.px]="activeLeft()"
              [style.width.px]="activeWidth() - 2"
            >
              <input
                #cellEditor
                class="cell-editor"
                [style.height.px]="activeHeight() - 2"
                [value]="facade.editorValue()"
                autofocus
                (input)="onEditorInput($event)"
                (click)="captureEditorCursor($event)"
                (keyup)="captureEditorCursor($event)"
                (blur)="facade.commitEditorValue()"
                (keydown)="onEditorKeydown($event)"
              />

              @if (facade.functionSuggestions().length > 0) {
                <div class="cell-editor-hints">
                  <app-function-suggestions
                    [suggestions]="facade.functionSuggestions()"
                    [activeIndex]="facade.activeFunctionSuggestionIndex()"
                    (choose)="onEditorSuggestionChosen($event)"
                  />
                </div>
              }
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        min-height: 0;
        height: 100%;
        overflow: hidden;
        border: 1px solid #c6c6c6;
        background: #ffffff;
      }

      .grid-root {
        position: relative;
        height: 100%;
        background: #ffffff;
        user-select: none;
      }

      .corner,
      .col-header,
      .row-header {
        position: absolute;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #f3f3f3;
        color: #3b3b3b;
        font: 600 0.74rem/1 'Segoe UI', sans-serif;
        border-right: 1px solid #d9d9d9;
        border-bottom: 1px solid #d9d9d9;
      }

      .corner {
        top: 0;
        left: 0;
        z-index: 8;
        width: 48px;
        height: 28px;
        padding: 0;
        border-top: 0;
        border-left: 0;
        cursor: pointer;
      }

      .corner::before {
        content: '';
        width: 0;
        height: 0;
        border-right: 10px solid transparent;
        border-bottom: 10px solid #b6b6b6;
      }

      .column-headers {
        position: absolute;
        top: 0;
        left: 48px;
        right: 0;
        height: 28px;
        overflow: hidden;
        z-index: 7;
      }

      .row-headers {
        position: absolute;
        top: 28px;
        left: 0;
        bottom: 0;
        width: 48px;
        overflow: hidden;
        z-index: 7;
      }

      .col-header {
        top: 0;
        height: 28px;
      }

      .row-header {
        left: 0;
        width: 48px;
      }

      .col-header--active,
      .row-header--active {
        background: #d8ead3;
        color: #0f5d2f;
      }

      .grid-scroll-host {
        position: absolute;
        inset: 28px 0 0 48px;
        overflow: auto;
        background: #ffffff;
      }

      .grid-canvas {
        position: relative;
        background: #ffffff;
      }

      .grid-line {
        position: absolute;
        background: #ebebeb;
        pointer-events: none;
      }

      .grid-line--v {
        top: 0;
        width: 1px;
        height: 100%;
      }

      .grid-line--h {
        left: 0;
        width: 100%;
        height: 1px;
      }

      .cell-content {
        position: absolute;
        z-index: 2;
        display: flex;
        align-items: center;
        padding: 0 6px;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        background-clip: padding-box;
      }

      .cell-content--error {
        color: #c00000;
      }

      .selection {
        position: absolute;
        pointer-events: none;
      }

      .selection--range {
        z-index: 1;
        background: rgba(33, 115, 70, 0.08);
      }

      .selection--preview {
        z-index: 3;
        border: 2px dashed rgba(33, 115, 70, 0.65);
        background: rgba(33, 115, 70, 0.03);
      }

      .selection--active {
        z-index: 4;
        border: 2px solid #217346;
        box-shadow: inset 0 0 0 1px #ffffff;
      }

      .fill-handle {
        position: absolute;
        z-index: 5;
        width: 7px;
        height: 7px;
        padding: 0;
        border: 1px solid #ffffff;
        background: #217346;
        cursor: crosshair;
      }

      .resize-handle {
        position: absolute;
        padding: 0;
        border: 0;
        background: transparent;
      }

      .resize-handle--col {
        top: 0;
        right: -3px;
        width: 6px;
        height: 100%;
        cursor: col-resize;
      }

      .resize-handle--row {
        left: 0;
        bottom: -3px;
        width: 100%;
        height: 6px;
        cursor: row-resize;
      }

      .cell-editor-wrap {
        position: absolute;
        z-index: 7;
      }

      .cell-editor {
        width: 100%;
        padding: 0 6px;
        border: 2px solid #217346;
        background: #ffffff;
        font: 400 0.84rem/1.2 'Aptos', 'Segoe UI', sans-serif;
        color: #111111;
      }

      .cell-editor-hints {
        position: absolute;
        top: calc(100% + 4px);
        left: -1px;
        z-index: 9;
      }

      .cell-editor:focus {
        outline: none;
      }
    `,
  ],
})
export class SpreadsheetGridComponent implements AfterViewInit {
  readonly facade = inject(SpreadsheetFacade);
  readonly viewportState = inject(GridViewportService);
  readonly destroyRef = inject(DestroyRef);
  readonly hostRef = inject(ElementRef<HTMLElement>);
  readonly viewportRef = viewChild.required<ElementRef<HTMLDivElement>>('viewport');
  readonly dataLayerRef = viewChild.required<ElementRef<HTMLDivElement>>('dataLayer');
  readonly cellEditorRef = viewChild<ElementRef<HTMLInputElement>>('cellEditor');
  readonly columnLabel = columnIndexToLabel;

  readonly visibleRows = computed(() => {
    const range = this.viewportState.visibleRows();
    return Array.from({ length: range.end - range.start + 1 }, (_, index) => range.start + index);
  });

  readonly visibleCols = computed(() => {
    const range = this.viewportState.visibleCols();
    return Array.from({ length: range.end - range.start + 1 }, (_, index) => range.start + index);
  });

  readonly visibleCells = computed(() => {
    const rows = this.visibleRows();
    const cols = this.visibleCols();
    if (rows.length === 0 || cols.length === 0) {
      return [];
    }

    return this.facade
      .getVisibleCells(rows[0], rows.at(-1) ?? rows[0], cols[0], cols.at(-1) ?? cols[0])
      .map((cell) => ({
        key: `${cell.row}:${cell.col}:${cell.display}:${cell.styleId ?? 'default'}`,
        ...cell,
      }));
  });

  readonly verticalGridLines = computed(() => {
    const cols = this.visibleCols();
    if (cols.length === 0) {
      return [];
    }

    const lines = cols.map((col) => ({
      key: `c${col}`,
      offset: this.viewportState.colOffset(col),
    }));
    const last = cols.at(-1) ?? 0;
    lines.push({
      key: `c${last + 1}`,
      offset: this.viewportState.colOffset(last) + this.viewportState.getColWidth(last),
    });
    return lines;
  });

  readonly horizontalGridLines = computed(() => {
    const rows = this.visibleRows();
    if (rows.length === 0) {
      return [];
    }

    const lines = rows.map((row) => ({
      key: `r${row}`,
      offset: this.viewportState.rowOffset(row),
    }));
    const last = rows.at(-1) ?? 0;
    lines.push({
      key: `r${last + 1}`,
      offset: this.viewportState.rowOffset(last) + this.viewportState.getRowHeight(last),
    });
    return lines;
  });

  readonly selectionTop = computed(() => this.viewportState.rowOffset(this.facade.selection.normalized().startRow));
  readonly selectionLeft = computed(() => this.viewportState.colOffset(this.facade.selection.normalized().startCol));
  readonly selectionWidth = computed(() =>
    this.viewportState.rangeWidth(
      this.facade.selection.normalized().startCol,
      this.facade.selection.normalized().endCol,
    ),
  );
  readonly selectionHeight = computed(() =>
    this.viewportState.rangeHeight(
      this.facade.selection.normalized().startRow,
      this.facade.selection.normalized().endRow,
    ),
  );
  readonly activeTop = computed(() => this.viewportState.rowOffset(this.facade.selection.activeCell().row));
  readonly activeLeft = computed(() => this.viewportState.colOffset(this.facade.selection.activeCell().col));
  readonly activeWidth = computed(() => this.viewportState.getColWidth(this.facade.selection.activeCell().col));
  readonly activeHeight = computed(() => this.viewportState.getRowHeight(this.facade.selection.activeCell().row));
  readonly fillHandleTop = computed(() => this.selectionTop() + this.selectionHeight() - 4);
  readonly fillHandleLeft = computed(() => this.selectionLeft() + this.selectionWidth() - 4);
  readonly dragMode = signal<DragMode>(null);
  readonly fillPreviewTarget = signal<{ row: number; col: number } | null>(null);
  readonly fillPreviewBounds = computed(() => {
    const target = this.fillPreviewTarget();
    if (!target) {
      return null;
    }

    const range = this.facade.selection.normalized();
    const topRow = Math.min(range.startRow, target.row);
    const bottomRow = Math.max(range.endRow, target.row);
    const leftCol = Math.min(range.startCol, target.col);
    const rightCol = Math.max(range.endCol, target.col);

    return {
      top: this.viewportState.rowOffset(topRow),
      left: this.viewportState.colOffset(leftCol),
      width: this.viewportState.rangeWidth(leftCol, rightCol),
      height: this.viewportState.rangeHeight(topRow, bottomRow),
    };
  });

  private dragSubscription: Subscription | null = null;
  private pendingScrollFrame: number | null = null;
  private resizeOrigin = { row: -1, col: -1, startX: 0, startY: 0, startSize: 0 };

  constructor() {
    effect(() => {
      const sheet = this.facade.activeSheet();
      this.viewportState.setContent(sheet.rowCount, sheet.colCount);
    });
  }

  ngAfterViewInit(): void {
    const viewport = this.viewportRef().nativeElement;
    this.viewportState.setViewport(viewport.clientWidth, viewport.clientHeight);
    fromEvent(window, 'resize')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.viewportState.setViewport(viewport.clientWidth, viewport.clientHeight));
  }

  onScroll(event: Event): void {
    const target = event.target as HTMLDivElement;
    if (this.pendingScrollFrame !== null) {
      cancelAnimationFrame(this.pendingScrollFrame);
    }
    this.pendingScrollFrame = requestAnimationFrame(() => {
      this.viewportState.updateScroll(target.scrollTop, target.scrollLeft);
      this.pendingScrollFrame = null;
    });
  }

  onColumnHeaderMouseDown(col: number, event: MouseEvent): void {
    if ((event.target as HTMLElement).closest('.resize-handle')) {
      return;
    }
    event.preventDefault();
    this.hostRef.nativeElement.focus();
    this.facade.selectColumn(col);
  }

  onRowHeaderMouseDown(row: number, event: MouseEvent): void {
    if ((event.target as HTMLElement).closest('.resize-handle')) {
      return;
    }
    event.preventDefault();
    this.hostRef.nativeElement.focus();
    this.facade.selectRow(row);
  }

  selectAll(): void {
    this.hostRef.nativeElement.focus();
    this.facade.selectAll();
  }

  startSelectionDrag(event: MouseEvent): void {
    if (event.button !== 0) {
      return;
    }

    this.hostRef.nativeElement.focus();
    const coordinate = this.resolvePointerCoordinate(event);
    if (!coordinate) {
      return;
    }

    event.preventDefault();
    this.dragMode.set('selection');
    this.facade.selectCell(coordinate.row, coordinate.col, event.shiftKey);
    this.bindWindowDrag((moveEvent) => {
      const next = this.resolvePointerCoordinate(moveEvent);
      if (next) {
        this.facade.selectCell(next.row, next.col, true);
      }
    });
  }

  startFillDrag(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragMode.set('fill');
    const range = this.facade.selection.normalized();
    this.fillPreviewTarget.set({ row: range.endRow, col: range.endCol });
    this.bindWindowDrag(
      (moveEvent) => {
        const next = this.resolvePointerCoordinate(moveEvent);
        if (next) {
          this.fillPreviewTarget.set(next);
        }
      },
      (upEvent) => {
        const coordinate = this.fillPreviewTarget() ?? this.resolvePointerCoordinate(upEvent);
        this.fillPreviewTarget.set(null);
        if (coordinate) {
          this.facade.autofillSelectionTo(coordinate.row, coordinate.col);
        }
      },
    );
  }

  startColumnResize(col: number, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragMode.set('col-resize');
    this.resizeOrigin = {
      row: -1,
      col,
      startX: event.clientX,
      startY: event.clientY,
      startSize: this.viewportState.getColWidth(col),
    };
    this.bindWindowDrag(
      (moveEvent) => {
        this.viewportState.setColWidth(col, this.resizeOrigin.startSize + (moveEvent.clientX - this.resizeOrigin.startX));
      },
      () => {
        this.facade.resizeColumn(col, this.viewportState.getColWidth(col));
      },
    );
  }

  startRowResize(row: number, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragMode.set('row-resize');
    this.resizeOrigin = {
      row,
      col: -1,
      startX: event.clientX,
      startY: event.clientY,
      startSize: this.viewportState.getRowHeight(row),
    };
    this.bindWindowDrag(
      (moveEvent) => {
        this.viewportState.setRowHeight(row, this.resizeOrigin.startSize + (moveEvent.clientY - this.resizeOrigin.startY));
      },
      () => {
        this.facade.resizeRow(row, this.viewportState.getRowHeight(row));
      },
    );
  }

  onGridDoubleClick(event: MouseEvent): void {
    const coordinate = this.resolvePointerCoordinate(event);
    if (!coordinate) {
      return;
    }
    this.facade.selectCell(coordinate.row, coordinate.col);
    this.facade.startEdit();
  }

  onEditorInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.facade.updateEditorValue(input.value, input.selectionStart ?? input.value.length);
  }

  captureEditorCursor(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.facade.updateEditorCursor(input.selectionStart ?? input.value.length);
  }

  onEditorKeydown(event: KeyboardEvent): void {
    const suggestionsVisible = this.facade.functionSuggestions().length > 0;

    if (suggestionsVisible && event.key === 'ArrowDown') {
      event.preventDefault();
      this.facade.moveFunctionSuggestion(1);
      return;
    }

    if (suggestionsVisible && event.key === 'ArrowUp') {
      event.preventDefault();
      this.facade.moveFunctionSuggestion(-1);
      return;
    }

    if (suggestionsVisible && (event.key === 'Enter' || event.key === 'Tab')) {
      event.preventDefault();
      this.applyEditorSuggestion();
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      this.facade.commitEditorValue();
      this.facade.moveSelection(event.shiftKey ? -1 : 1, 0);
      this.scrollActiveIntoView();
      return;
    }

    if (event.key === 'Tab') {
      event.preventDefault();
      this.facade.commitEditorValue();
      this.facade.moveSelection(0, event.shiftKey ? -1 : 1);
      this.scrollActiveIntoView();
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      this.facade.cancelEdit();
    }
  }

  onEditorSuggestionChosen(name: string): void {
    const suggestions = this.facade.functionSuggestions();
    const index = suggestions.findIndex((suggestion) => suggestion.name === name);
    if (index >= 0) {
      this.facade.activeFunctionSuggestionIndex.set(index);
    }
    this.applyEditorSuggestion();
  }

  onKeydown(event: KeyboardEvent): void {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      event.shiftKey ? this.facade.redo() : this.facade.undo();
      return;
    }

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd') {
      event.preventDefault();
      const range = this.facade.selection.normalized();
      this.facade.autofillSelectionTo(range.endRow + 1, range.endCol);
      return;
    }

    if (event.key === 'Delete' && !this.facade.editing()) {
      event.preventDefault();
      this.facade.clearSelectionContents();
      return;
    }

    if (event.key === 'F2') {
      event.preventDefault();
      this.facade.startEdit();
      return;
    }

    if (event.key === 'Enter' && !this.facade.editing()) {
      event.preventDefault();
      this.facade.startEdit();
      return;
    }

    if (event.key === 'Tab' && !this.facade.editing()) {
      event.preventDefault();
      this.facade.moveSelection(0, event.shiftKey ? -1 : 1);
      this.scrollActiveIntoView();
      return;
    }

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key) && !this.facade.editing()) {
      event.preventDefault();
      const deltas: Record<string, [number, number]> = {
        ArrowUp: [-1, 0],
        ArrowDown: [1, 0],
        ArrowLeft: [0, -1],
        ArrowRight: [0, 1],
      };
      const [rowDelta, colDelta] = deltas[event.key];
      this.facade.moveSelection(rowDelta, colDelta, event.shiftKey);
      this.scrollActiveIntoView();
      return;
    }

    if (!this.facade.editing() && event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      this.facade.startEdit(event.key);
    }
  }

  async onCopy(event: ClipboardEvent): Promise<void> {
    event.preventDefault();
    const text = this.facade.copySelectionAsTsv();
    event.clipboardData?.setData('text/plain', text);
    await navigator.clipboard.writeText(text).catch(() => undefined);
  }

  onPaste(event: ClipboardEvent): void {
    const text = event.clipboardData?.getData('text/plain');
    if (!text) {
      return;
    }
    event.preventDefault();
    this.facade.pasteTsv(text);
  }

  isRowSelected(row: number): boolean {
    const range = this.facade.selection.normalized();
    return row >= range.startRow && row <= range.endRow;
  }

  isColumnSelected(col: number): boolean {
    const range = this.facade.selection.normalized();
    return col >= range.startCol && col <= range.endCol;
  }

  columnHeaderLeft(col: number): number {
    return this.viewportState.colOffset(col) - this.viewportState.scrollLeft();
  }

  rowHeaderTop(row: number): number {
    return this.viewportState.rowOffset(row) - this.viewportState.scrollTop();
  }

  private resolvePointerCoordinate(event: MouseEvent): { row: number; col: number } | null {
    const rect = this.dataLayerRef().nativeElement.getBoundingClientRect();
    const x = this.viewportState.scrollLeft() + event.clientX - rect.left;
    const y = this.viewportState.scrollTop() + event.clientY - rect.top;
    if (x < 0 || y < 0) {
      return null;
    }

    const row = this.viewportState.rowAt(y);
    const col = this.viewportState.colAt(x);
    if (row < 0 || col < 0 || row >= this.facade.activeSheet().rowCount || col >= this.facade.activeSheet().colCount) {
      return null;
    }

    return { row, col };
  }

  private bindWindowDrag(onMove: (event: MouseEvent) => void, onUp?: (event: MouseEvent) => void): void {
    this.dragSubscription?.unsubscribe();
    const move$ = fromEvent<MouseEvent>(window, 'mousemove').subscribe((event) => {
      this.autoscroll(event);
      onMove(event);
    });
    const up$ = fromEvent<MouseEvent>(window, 'mouseup').subscribe((event) => {
      this.dragSubscription?.unsubscribe();
      this.dragSubscription = null;
      this.dragMode.set(null);
      onUp?.(event);
    });
    this.dragSubscription = new Subscription();
    this.dragSubscription.add(move$);
    this.dragSubscription.add(up$);
  }

  private autoscroll(event: MouseEvent): void {
    const viewport = this.viewportRef().nativeElement;
    const rect = viewport.getBoundingClientRect();
    const threshold = 28;
    let deltaX = 0;
    let deltaY = 0;

    if (event.clientX < rect.left + threshold) {
      deltaX = -Math.min(24, rect.left + threshold - event.clientX);
    } else if (event.clientX > rect.right - threshold) {
      deltaX = Math.min(24, event.clientX - (rect.right - threshold));
    }

    if (event.clientY < rect.top + threshold) {
      deltaY = -Math.min(18, rect.top + threshold - event.clientY);
    } else if (event.clientY > rect.bottom - threshold) {
      deltaY = Math.min(18, event.clientY - (rect.bottom - threshold));
    }

    if (deltaX !== 0 || deltaY !== 0) {
      viewport.scrollLeft += deltaX;
      viewport.scrollTop += deltaY;
      this.viewportState.updateScroll(viewport.scrollTop, viewport.scrollLeft);
    }
  }

  private scrollActiveIntoView(): void {
    const active = this.facade.selection.activeCell();
    this.viewportState.ensureVisible(active.row, active.col, this.viewportRef().nativeElement);
  }

  private applyEditorSuggestion(): void {
    const cursor = this.facade.applyFunctionSuggestionByIndex();
    if (cursor === null) {
      return;
    }

    queueMicrotask(() => {
      const editor = this.cellEditorRef()?.nativeElement;
      if (!editor) {
        return;
      }
      editor.focus();
      editor.setSelectionRange(cursor, cursor);
    });
  }
}
