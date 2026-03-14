import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { fromEvent } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SpreadsheetFacade } from '../services/spreadsheet.facade';
import { GridViewportService } from '../services/grid-viewport.service';
import { columnIndexToLabel } from '../../../core/spreadsheet/utils/cell-address.util';

@Component({
  selector: 'app-spreadsheet-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'grid-shell',
    tabindex: '0',
    '(keydown)': 'onKeydown($event)',
    '(copy)': 'onCopy($event)',
    '(paste)': 'onPaste($event)',
  },
  template: `
    <div #viewport class="grid-viewport" (scroll)="onScroll($event)">
      <div
        class="grid-surface"
        [style.width.px]="viewportState.contentWidth() + viewportState.headerWidth"
        [style.height.px]="viewportState.contentHeight() + viewportState.headerHeight"
      >
        <div class="corner"></div>

        @for (col of visibleCols(); track col) {
          <div
            class="col-header"
            [class.col-header--active]="isColumnSelected(col)"
            [style.left.px]="viewportState.headerWidth + viewportState.colOffset(col)"
            [style.width.px]="viewportState.colWidth()"
          >
            {{ columnLabel(col) }}
          </div>
        }

        @for (row of visibleRows(); track row) {
          <div
            class="row-header"
            [class.row-header--active]="isRowSelected(row)"
            [style.top.px]="viewportState.headerHeight + viewportState.rowOffset(row)"
            [style.height.px]="viewportState.rowHeight()"
          >
            {{ row + 1 }}
          </div>
        }

        <div
          #dataLayer
          class="grid-data"
          role="grid"
          [style.top.px]="viewportState.headerHeight"
          [style.left.px]="viewportState.headerWidth"
          [style.width.px]="viewportState.contentWidth()"
          [style.height.px]="viewportState.contentHeight()"
          [style.--cell-width.px]="viewportState.colWidth()"
          [style.--cell-height.px]="viewportState.rowHeight()"
          (click)="onGridPointer($event)"
          (dblclick)="onGridDoubleClick($event)"
        >
          <div class="grid-background"></div>

          <div
            class="selection selection--range"
            [style.top.px]="selectionTop()"
            [style.left.px]="selectionLeft()"
            [style.width.px]="selectionWidth()"
            [style.height.px]="selectionHeight()"
          ></div>

          <div
            class="selection selection--active"
            [style.top.px]="activeTop()"
            [style.left.px]="activeLeft()"
            [style.width.px]="viewportState.colWidth()"
            [style.height.px]="viewportState.rowHeight()"
          ></div>

          @for (cell of visibleCells(); track cell.key) {
            <div
              class="cell-content"
              [class.cell-content--error]="cell.display.startsWith('#')"
              [style.top.px]="viewportState.rowOffset(cell.row)"
              [style.left.px]="viewportState.colOffset(cell.col)"
              [style.width.px]="viewportState.colWidth() - 1"
              [style.height.px]="viewportState.rowHeight() - 1"
              [style.font-weight]="cell.style.fontWeight ?? 'normal'"
              [style.font-style]="cell.style.italic ? 'italic' : 'normal'"
              [style.text-decoration]="cell.style.underline ? 'underline' : 'none'"
              [style.text-align]="cell.style.textAlign ?? 'left'"
              [style.color]="cell.style.color ?? '#111111'"
              [style.background]="cell.style.backgroundColor ?? 'transparent'"
              [style.font-size.px]="cell.style.fontSize ?? 12"
              [style.font-family]="cell.style.fontFamily ?? 'Aptos, Segoe UI, sans-serif'"
            >
              {{ cell.display }}
            </div>
          }

          @if (facade.editing()) {
            <input
              class="cell-editor"
              [style.top.px]="activeTop()"
              [style.left.px]="activeLeft()"
              [style.width.px]="viewportState.colWidth() - 2"
              [style.height.px]="viewportState.rowHeight() - 2"
              [value]="facade.editorValue()"
              autofocus
              (input)="onEditorInput($event)"
              (blur)="facade.commitEditorValue()"
              (keydown.enter)="facade.commitEditorValue()"
              (keydown.escape)="facade.cancelEdit()"
            />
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

      .grid-viewport {
        position: relative;
        height: 100%;
        overflow: auto;
        background: #ffffff;
      }

      .grid-surface {
        position: relative;
      }

      .corner,
      .col-header,
      .row-header {
        position: sticky;
        z-index: 6;
        display: grid;
        place-items: center;
        background: #f3f3f3;
        color: #3b3b3b;
        font: 600 0.74rem/1 'Segoe UI', sans-serif;
        border-right: 1px solid #d9d9d9;
        border-bottom: 1px solid #d9d9d9;
      }

      .corner {
        inset: 0 auto auto 0;
        width: 64px;
        height: 40px;
      }

      .col-header {
        top: 0;
        height: 40px;
      }

      .row-header {
        left: 0;
        width: 64px;
      }

      .col-header--active,
      .row-header--active {
        background: #d8ead3;
        color: #0f5d2f;
      }

      .grid-data {
        position: absolute;
        overflow: hidden;
      }

      .grid-background {
        position: absolute;
        inset: 0;
        background-image:
          repeating-linear-gradient(
            0deg,
            transparent 0,
            transparent calc(var(--cell-height) - 1px),
            #ebebeb calc(var(--cell-height) - 1px),
            #ebebeb var(--cell-height)
          ),
          repeating-linear-gradient(
            90deg,
            transparent 0,
            transparent calc(var(--cell-width) - 1px),
            #ebebeb calc(var(--cell-width) - 1px),
            #ebebeb var(--cell-width)
          );
        pointer-events: none;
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

      .selection--active {
        z-index: 4;
        border: 2px solid #217346;
        box-shadow: inset 0 0 0 1px #ffffff;
      }

      .cell-editor {
        position: absolute;
        z-index: 7;
        padding: 0 6px;
        border: 2px solid #217346;
        background: #ffffff;
        font: 400 0.84rem/1.2 'Aptos', 'Segoe UI', sans-serif;
        color: #111111;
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

  readonly selectionTop = computed(() => this.viewportState.rowOffset(this.facade.selection.normalized().startRow));
  readonly selectionLeft = computed(() => this.viewportState.colOffset(this.facade.selection.normalized().startCol));
  readonly selectionWidth = computed(
    () =>
      (this.facade.selection.normalized().endCol - this.facade.selection.normalized().startCol + 1) *
      this.viewportState.colWidth(),
  );
  readonly selectionHeight = computed(
    () =>
      (this.facade.selection.normalized().endRow - this.facade.selection.normalized().startRow + 1) *
      this.viewportState.rowHeight(),
  );
  readonly activeTop = computed(() => this.viewportState.rowOffset(this.facade.selection.activeCell().row));
  readonly activeLeft = computed(() => this.viewportState.colOffset(this.facade.selection.activeCell().col));
  private pendingScrollFrame: number | null = null;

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

  onGridPointer(event: MouseEvent): void {
    this.hostRef.nativeElement.focus();
    const coordinate = this.resolvePointerCoordinate(event);
    if (!coordinate) {
      return;
    }
    this.facade.selectCell(coordinate.row, coordinate.col, event.shiftKey);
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
    this.facade.updateEditorValue((event.target as HTMLInputElement).value);
  }

  onKeydown(event: KeyboardEvent): void {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      event.shiftKey ? this.facade.redo() : this.facade.undo();
      return;
    }

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'b') {
      event.preventDefault();
      this.facade.applyStyleToSelection({ fontWeight: this.facade.activeCellStyle().fontWeight === 'bold' ? 'normal' : 'bold' });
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

    if (event.key === 'Tab') {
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

  private resolvePointerCoordinate(event: MouseEvent): { row: number; col: number } | null {
    const rect = this.dataLayerRef().nativeElement.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (x < 0 || y < 0) {
      return null;
    }

    const row = Math.floor(y / this.viewportState.rowHeight());
    const col = Math.floor(x / this.viewportState.colWidth());
    if (row < 0 || col < 0 || row >= this.facade.activeSheet().rowCount || col >= this.facade.activeSheet().colCount) {
      return null;
    }

    return { row, col };
  }

  private scrollActiveIntoView(): void {
    const active = this.facade.selection.activeCell();
    this.viewportState.ensureVisible(active.row, active.col, this.viewportRef().nativeElement);
  }
}
