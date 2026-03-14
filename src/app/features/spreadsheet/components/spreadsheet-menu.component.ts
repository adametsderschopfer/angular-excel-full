import { ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from '@angular/core';
import { SpreadsheetFacade } from '../services/spreadsheet.facade';

@Component({
  selector: 'app-spreadsheet-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="menu-bar" aria-label="Spreadsheet menu">
      <details class="menu">
        <summary>File</summary>
        <div class="menu__panel">
          <button type="button" class="menu__item" (click)="createWorkbook()">New workbook</button>
          <button type="button" class="menu__item" (click)="facade.saveNow()">Save</button>
          <button type="button" class="menu__item" (click)="openCsvImport()">Import CSV</button>
          <button type="button" class="menu__item" (click)="openXlsxImport()">Import XLSX</button>
          <button type="button" class="menu__item" (click)="downloadCsv()">Export CSV</button>
          <button type="button" class="menu__item" (click)="downloadXlsx()">Export XLSX</button>
        </div>
      </details>

      <button type="button" class="menu-bar__action" (click)="createWorkbook()">New table</button>
      <button type="button" class="menu-bar__action" (click)="facade.addSheet()">New sheet</button>

      <input #csvInput type="file" accept=".csv" hidden (change)="importCsv($event)" />
      <input #xlsxInput type="file" accept=".xlsx,.xlsm,.xls" hidden (change)="importXlsx($event)" />
    </nav>
  `,
  styles: [
    `
      .menu-bar {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 0 10px;
        height: 34px;
        border-bottom: 1px solid #d2d2d2;
        background: #fbfbfb;
      }

      .menu,
      .menu-bar__action {
        position: relative;
      }

      summary,
      .menu-bar__action,
      .menu__item {
        height: 28px;
        border: 1px solid transparent;
        border-radius: 3px;
        background: transparent;
        color: #222222;
        font: 600 0.78rem/1 'Segoe UI', sans-serif;
      }

      summary,
      .menu-bar__action {
        display: inline-flex;
        align-items: center;
        padding: 0 10px;
      }

      summary {
        list-style: none;
        cursor: pointer;
      }

      summary::-webkit-details-marker {
        display: none;
      }

      .menu[open] summary,
      .menu-bar__action:hover,
      .menu__item:hover {
        background: #edf6ef;
        color: #217346;
      }

      .menu__panel {
        position: absolute;
        top: calc(100% + 4px);
        left: 0;
        z-index: 20;
        display: grid;
        gap: 2px;
        min-width: 180px;
        padding: 6px;
        border: 1px solid #d0d0d0;
        background: #ffffff;
        box-shadow: 0 10px 24px rgba(15, 23, 42, 0.12);
      }

      .menu__item {
        display: flex;
        align-items: center;
        width: 100%;
        padding: 0 10px;
        text-align: left;
      }
    `,
  ],
})
export class SpreadsheetMenuComponent {
  readonly facade = inject(SpreadsheetFacade);
  readonly csvInput = viewChild.required<ElementRef<HTMLInputElement>>('csvInput');
  readonly xlsxInput = viewChild.required<ElementRef<HTMLInputElement>>('xlsxInput');

  createWorkbook(): void {
    this.facade.createWorkbook();
  }

  openCsvImport(): void {
    this.csvInput().nativeElement.click();
  }

  openXlsxImport(): void {
    this.xlsxInput().nativeElement.click();
  }

  async importCsv(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) {
      await this.facade.importCsv(file);
      (event.target as HTMLInputElement).value = '';
    }
  }

  async importXlsx(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) {
      await this.facade.importXlsx(file);
      (event.target as HTMLInputElement).value = '';
    }
  }

  downloadCsv(): void {
    this.downloadBlob(this.facade.exportCsv(), `${this.facade.summary().name}.csv`);
  }

  async downloadXlsx(): Promise<void> {
    this.downloadBlob(await this.facade.exportXlsx(), `${this.facade.summary().name}.xlsx`);
  }

  private downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }
}
