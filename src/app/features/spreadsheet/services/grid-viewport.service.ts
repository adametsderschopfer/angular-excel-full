import { Injectable, computed, signal } from '@angular/core';
import { ColMeta, RowMeta } from '../../../core/spreadsheet/models/spreadsheet.types';

const DEFAULT_ROW_HEIGHT = 24;
const DEFAULT_COL_WIDTH = 88;
const HEADER_HEIGHT = 28;
const HEADER_WIDTH = 48;
const OVERSCAN_ROWS = 6;
const OVERSCAN_COLS = 3;

@Injectable({ providedIn: 'root' })
export class GridViewportService {
  readonly totalRows = signal(1000);
  readonly totalCols = signal(50);
  readonly scrollTop = signal(0);
  readonly scrollLeft = signal(0);
  readonly viewportWidth = signal(1200);
  readonly viewportHeight = signal(720);
  readonly defaultRowHeight = signal(DEFAULT_ROW_HEIGHT);
  readonly defaultColWidth = signal(DEFAULT_COL_WIDTH);
  readonly rowHeights = signal(new Map<number, number>());
  readonly colWidths = signal(new Map<number, number>());
  readonly headerHeight = HEADER_HEIGHT;
  readonly headerWidth = HEADER_WIDTH;

  readonly visibleRows = computed(() => {
    const start = Math.max(0, this.rowAt(this.scrollTop()) - OVERSCAN_ROWS);
    const end = Math.min(this.totalRows() - 1, this.rowAt(this.scrollTop() + this.viewportHeight()) + OVERSCAN_ROWS);
    return { start, end };
  });

  readonly visibleCols = computed(() => {
    const start = Math.max(0, this.colAt(this.scrollLeft()) - OVERSCAN_COLS);
    const end = Math.min(this.totalCols() - 1, this.colAt(this.scrollLeft() + this.viewportWidth()) + OVERSCAN_COLS);
    return { start, end };
  });

  readonly contentWidth = computed(() => this.totalCols() * this.defaultColWidth() + this.totalDiff(this.colWidths(), this.defaultColWidth()));
  readonly contentHeight = computed(() => this.totalRows() * this.defaultRowHeight() + this.totalDiff(this.rowHeights(), this.defaultRowHeight()));

  setViewport(width: number, height: number): void {
    this.viewportWidth.set(width);
    this.viewportHeight.set(height);
  }

  setContent(totalRows: number, totalCols: number): void {
    this.totalRows.set(totalRows);
    this.totalCols.set(totalCols);
  }

  loadSheetMetrics(rowMeta: Map<number, RowMeta>, colMeta: Map<number, ColMeta>): void {
    this.rowHeights.set(new Map(Array.from(rowMeta.entries()).flatMap(([index, meta]) => (meta.height ? [[index, meta.height]] : []))));
    this.colWidths.set(new Map(Array.from(colMeta.entries()).flatMap(([index, meta]) => (meta.width ? [[index, meta.width]] : []))));
  }

  updateScroll(top: number, left: number): void {
    this.scrollTop.set(top);
    this.scrollLeft.set(left);
  }

  getRowHeight(row: number): number {
    return this.rowHeights().get(row) ?? this.defaultRowHeight();
  }

  getColWidth(col: number): number {
    return this.colWidths().get(col) ?? this.defaultColWidth();
  }

  setRowHeight(row: number, height: number): void {
    this.rowHeights.update((current) => {
      const next = new Map(current);
      next.set(row, Math.max(18, Math.round(height)));
      return next;
    });
  }

  setColWidth(col: number, width: number): void {
    this.colWidths.update((current) => {
      const next = new Map(current);
      next.set(col, Math.max(44, Math.round(width)));
      return next;
    });
  }

  rowOffset(row: number): number {
    return row * this.defaultRowHeight() + this.offsetAdjustment(this.rowHeights(), this.defaultRowHeight(), row);
  }

  colOffset(col: number): number {
    return col * this.defaultColWidth() + this.offsetAdjustment(this.colWidths(), this.defaultColWidth(), col);
  }

  rangeHeight(startRow: number, endRow: number): number {
    let total = 0;
    for (let row = startRow; row <= endRow; row += 1) {
      total += this.getRowHeight(row);
    }
    return total;
  }

  rangeWidth(startCol: number, endCol: number): number {
    let total = 0;
    for (let col = startCol; col <= endCol; col += 1) {
      total += this.getColWidth(col);
    }
    return total;
  }

  rowAt(offset: number): number {
    return this.indexAt(offset, this.totalRows(), this.defaultRowHeight(), this.getRowHeight.bind(this), this.rowOffset.bind(this));
  }

  colAt(offset: number): number {
    return this.indexAt(offset, this.totalCols(), this.defaultColWidth(), this.getColWidth.bind(this), this.colOffset.bind(this));
  }

  ensureVisible(row: number, col: number, container: HTMLElement): void {
    const top = this.rowOffset(row);
    const left = this.colOffset(col);
    const bottom = top + this.getRowHeight(row);
    const right = left + this.getColWidth(col);

    if (top < container.scrollTop) {
      container.scrollTop = top;
    } else if (bottom > container.scrollTop + container.clientHeight) {
      container.scrollTop = bottom - container.clientHeight;
    }

    if (left < container.scrollLeft) {
      container.scrollLeft = left;
    } else if (right > container.scrollLeft + container.clientWidth) {
      container.scrollLeft = right - container.clientWidth;
    }
  }

  private totalDiff(map: Map<number, number>, base: number): number {
    let diff = 0;
    for (const value of map.values()) {
      diff += value - base;
    }
    return diff;
  }

  private offsetAdjustment(map: Map<number, number>, base: number, beforeIndex: number): number {
    let adjustment = 0;
    for (const [index, value] of map.entries()) {
      if (index < beforeIndex) {
        adjustment += value - base;
      }
    }
    return adjustment;
  }

  private indexAt(
    offset: number,
    total: number,
    base: number,
    sizeGetter: (index: number) => number,
    offsetGetter: (index: number) => number,
  ): number {
    let index = Math.max(0, Math.min(total - 1, Math.floor(offset / base)));
    while (index > 0 && offset < offsetGetter(index)) {
      index -= 1;
    }
    while (index < total - 1 && offset >= offsetGetter(index) + sizeGetter(index)) {
      index += 1;
    }
    return index;
  }
}
