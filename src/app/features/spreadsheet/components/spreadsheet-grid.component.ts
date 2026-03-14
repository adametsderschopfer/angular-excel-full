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
    <div class="grid-toolbar">
      <div>
        <strong>{{ facade.summary().name }}</strong>
        <span>{{ facade.status() }}</span>
      </div>
      <div class="grid-toolbar__stats">
        <span>{{ facade.activeSheet().rowCount }} rows</span>
        <span>{{ facade.activeSheet().colCount }} cols</span>
      </div>
    </div>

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

        @for (cell of visibleCells(); track cell.key) {
          <div
            class="cell"
            role="gridcell"
            [class.cell--active]="isActive(cell.row, cell.col)"
            [class.cell--selected]="isSelected(cell.row, cell.col)"
            [class.cell--error]="cell.display.startsWith('#')"
            [style.top.px]="viewportState.headerHeight + viewportState.rowOffset(cell.row)"
            [style.left.px]="viewportState.headerWidth + viewportState.colOffset(cell.col)"
            [style.width.px]="viewportState.colWidth()"
            [style.height.px]="viewportState.rowHeight()"
            (click)="select(cell.row, cell.col, $event.shiftKey)"
            (dblclick)="beginCellEdit(cell.row, cell.col)"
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
  `,
  styles: [
    `
      :host {
        display: grid;
        grid-template-rows: auto minmax(0, 1fr);
        min-height: 0;
        height: 100%;
        overflow: hidden;
      }

      .grid-toolbar {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 16px;
        padding: 0 4px 14px;
        color: #536276;
        font: 500 0.88rem/1.3 'IBM Plex Sans', 'Segoe UI', sans-serif;
      }

      .grid-toolbar strong {
        display: block;
        font-size: 1rem;
        color: #10203b;
      }

      .grid-toolbar__stats {
        display: flex;
        gap: 14px;
      }

      .grid-viewport {
        position: relative;
        overflow: auto;
        min-height: 0;
        height: 100%;
        border-radius: 18px;
        border: 1px solid rgba(27, 31, 35, 0.12);
        background:
          linear-gradient(180deg, rgba(234, 239, 247, 0.7), rgba(255, 255, 255, 0.92)),
          radial-gradient(circle at top left, rgba(239, 180, 97, 0.14), transparent 32%);
      }

      .grid-surface {
        position: relative;
      }

      .corner,
      .col-header,
      .row-header {
        position: sticky;
        z-index: 3;
        display: grid;
        place-items: center;
        background: rgba(238, 242, 248, 0.95);
        color: #536276;
        font: 600 0.76rem/1 'JetBrains Mono', monospace;
        border-right: 1px solid rgba(27, 31, 35, 0.08);
        border-bottom: 1px solid rgba(27, 31, 35, 0.08);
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
        background: rgba(16, 124, 90, 0.12);
        color: #0f6d58;
      }

      .cell {
        position: absolute;
        display: flex;
        align-items: center;
        padding: 0 10px;
        overflow: hidden;
        border: 1px solid rgba(27, 31, 35, 0.08);
        background: rgba(255, 255, 255, 0.78);
        color: #10203b;
        font: 500 0.9rem/1.2 'IBM Plex Sans', 'Segoe UI', sans-serif;
        text-align: left;
        white-space: nowrap;
      }

      .cell--selected {
        background: rgba(16, 124, 90, 0.09);
      }

      .cell--active {
        border: 2px solid #107c5a;
        z-index: 2;
        background: rgba(255, 255, 255, 0.98);
      }

      .cell--error {
        color: #b42318;
      }

      .cell-editor {
        position: absolute;
        z-index: 4;
        padding: 0 9px;
        border: 2px solid #107c5a;
        background: #fff;
        font: 500 0.92rem/1.2 'IBM Plex Sans', 'Segoe UI', sans-serif;
        color: #10203b;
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
        key: `${cell.row}:${cell.col}`,
        row: cell.row,
        col: cell.col,
        display: cell.display,
      }));
  });

  readonly activeTop = computed(
    () => this.viewportState.headerHeight + this.viewportState.rowOffset(this.facade.selection.activeCell().row),
  );
  readonly activeLeft = computed(
    () => this.viewportState.headerWidth + this.viewportState.colOffset(this.facade.selection.activeCell().col),
  );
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

  select(row: number, col: number, extend = false): void {
    this.hostRef.nativeElement.focus();
    this.facade.selectCell(row, col, extend);
  }

  beginCellEdit(row: number, col: number): void {
    this.facade.selectCell(row, col);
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

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd') {
      event.preventDefault();
      this.facade.fillSelectionDown();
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

  isActive(row: number, col: number): boolean {
    const active = this.facade.selection.activeCell();
    return active.row === row && active.col === col;
  }

  isSelected(row: number, col: number): boolean {
    return this.facade.selection.contains(row, col);
  }

  isRowSelected(row: number): boolean {
    const range = this.facade.selection.normalized();
    return row >= range.startRow && row <= range.endRow;
  }

  isColumnSelected(col: number): boolean {
    const range = this.facade.selection.normalized();
    return col >= range.startCol && col <= range.endCol;
  }

  private scrollActiveIntoView(): void {
    const active = this.facade.selection.activeCell();
    this.viewportState.ensureVisible(active.row, active.col, this.viewportRef().nativeElement);
  }
}
