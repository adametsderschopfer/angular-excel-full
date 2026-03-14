import { Injectable, computed, signal } from '@angular/core';

const DEFAULT_ROW_HEIGHT = 32;
const DEFAULT_COL_WIDTH = 128;
const HEADER_HEIGHT = 40;
const HEADER_WIDTH = 64;
const OVERSCAN_ROWS = 10;
const OVERSCAN_COLS = 4;

@Injectable({ providedIn: 'root' })
export class GridViewportService {
  readonly totalRows = signal(1000);
  readonly totalCols = signal(50);
  readonly scrollTop = signal(0);
  readonly scrollLeft = signal(0);
  readonly viewportWidth = signal(1200);
  readonly viewportHeight = signal(720);
  readonly rowHeight = signal(DEFAULT_ROW_HEIGHT);
  readonly colWidth = signal(DEFAULT_COL_WIDTH);
  readonly headerHeight = HEADER_HEIGHT;
  readonly headerWidth = HEADER_WIDTH;

  readonly visibleRows = computed(() => {
    const start = Math.max(0, Math.floor(this.scrollTop() / this.rowHeight()) - OVERSCAN_ROWS);
    const end = Math.min(
      this.totalRows() - 1,
      Math.ceil((this.scrollTop() + this.viewportHeight()) / this.rowHeight()) + OVERSCAN_ROWS,
    );
    return { start, end };
  });

  readonly visibleCols = computed(() => {
    const start = Math.max(0, Math.floor(this.scrollLeft() / this.colWidth()) - OVERSCAN_COLS);
    const end = Math.min(
      this.totalCols() - 1,
      Math.ceil((this.scrollLeft() + this.viewportWidth()) / this.colWidth()) + OVERSCAN_COLS,
    );
    return { start, end };
  });

  readonly contentWidth = computed(() => this.totalCols() * this.colWidth());
  readonly contentHeight = computed(() => this.totalRows() * this.rowHeight());

  setViewport(width: number, height: number): void {
    this.viewportWidth.set(width);
    this.viewportHeight.set(height);
  }

  setContent(totalRows: number, totalCols: number): void {
    this.totalRows.set(totalRows);
    this.totalCols.set(totalCols);
  }

  updateScroll(top: number, left: number): void {
    this.scrollTop.set(top);
    this.scrollLeft.set(left);
  }

  rowOffset(row: number): number {
    return row * this.rowHeight();
  }

  colOffset(col: number): number {
    return col * this.colWidth();
  }

  ensureVisible(row: number, col: number, container: HTMLElement): void {
    const top = this.rowOffset(row);
    const left = this.colOffset(col);
    const bottom = top + this.rowHeight();
    const right = left + this.colWidth();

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
}

