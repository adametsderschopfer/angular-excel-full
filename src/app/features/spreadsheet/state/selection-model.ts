import { computed, signal } from '@angular/core';
import { CellCoordinate } from '../../../core/spreadsheet/models/spreadsheet.types';

export interface SelectionState {
  anchor: CellCoordinate;
  focus: CellCoordinate;
  mode: 'cell' | 'range' | 'row' | 'column';
}

export class SelectionModel {
  private readonly state = signal<SelectionState>({
    anchor: { row: 0, col: 0 },
    focus: { row: 0, col: 0 },
    mode: 'cell',
  });

  readonly selection = this.state.asReadonly();
  readonly activeCell = computed(() => this.state().focus);
  readonly normalized = computed(() => {
    const { anchor, focus, mode } = this.state();
    return {
      startRow: Math.min(anchor.row, focus.row),
      endRow: Math.max(anchor.row, focus.row),
      startCol: Math.min(anchor.col, focus.col),
      endCol: Math.max(anchor.col, focus.col),
      mode,
    };
  });

  setActive(row: number, col: number): void {
    this.state.set({
      anchor: { row, col },
      focus: { row, col },
      mode: 'cell',
    });
  }

  extendTo(row: number, col: number): void {
    this.state.update((selection) => ({
      ...selection,
      focus: { row, col },
      mode: 'range',
    }));
  }

  selectRow(row: number, totalCols: number): void {
    this.state.set({
      anchor: { row, col: 0 },
      focus: { row, col: Math.max(0, totalCols - 1) },
      mode: 'row',
    });
  }

  selectColumn(col: number, totalRows: number): void {
    this.state.set({
      anchor: { row: 0, col },
      focus: { row: Math.max(0, totalRows - 1), col },
      mode: 'column',
    });
  }

  selectAll(totalRows: number, totalCols: number): void {
    this.state.set({
      anchor: { row: 0, col: 0 },
      focus: {
        row: Math.max(0, totalRows - 1),
        col: Math.max(0, totalCols - 1),
      },
      mode: 'range',
    });
  }

  move(rowDelta: number, colDelta: number, maxRows: number, maxCols: number, extend = false): void {
    const nextRow = clamp(this.activeCell().row + rowDelta, 0, Math.max(0, maxRows - 1));
    const nextCol = clamp(this.activeCell().col + colDelta, 0, Math.max(0, maxCols - 1));
    if (extend) {
      this.extendTo(nextRow, nextCol);
      return;
    }
    this.setActive(nextRow, nextCol);
  }

  contains(row: number, col: number): boolean {
    const range = this.normalized();
    return row >= range.startRow && row <= range.endRow && col >= range.startCol && col <= range.endCol;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
