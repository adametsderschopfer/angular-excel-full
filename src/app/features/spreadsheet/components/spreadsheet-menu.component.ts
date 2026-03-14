import { ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from '@angular/core';
import { SpreadsheetFacade } from '../services/spreadsheet.facade';

@Component({
  selector: 'app-spreadsheet-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="menu-bar" aria-label="Spreadsheet ribbon tabs">
      <div class="menu-bar__tabs">
        <details class="menu menu--file">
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

        <span class="menu-bar__tab menu-bar__tab--active">Home</span>
        <span class="menu-bar__tab">Insert</span>
        <span class="menu-bar__tab">Layout</span>
        <span class="menu-bar__tab">Formulas</span>
        <span class="menu-bar__tab">Data</span>
        <span class="menu-bar__tab">View</span>
      </div>

      <div class="menu-bar__actions">
        <button type="button" class="menu-bar__action menu-bar__action--primary" (click)="createWorkbook()">
          Blank workbook
        </button>
        <button type="button" class="menu-bar__action" (click)="facade.addSheet()">New sheet</button>
      </div>

      <input #csvInput type="file" accept=".csv" hidden (change)="importCsv($event)" />
      <input #xlsxInput type="file" accept=".xlsx,.xlsm,.xls" hidden (change)="importXlsx($event)" />
    </nav>
  `,
  styles: [
    `
      .menu-bar {
        display: flex;
        align-items: stretch;
        justify-content: space-between;
        gap: 10px;
        padding: 0 12px;
        height: 38px;
        border-bottom: 1px solid #d0d0d0;
        background: linear-gradient(#fafafa, #f2f2f2);
      }

      .menu-bar__tabs,
      .menu-bar__actions {
        display: flex;
        align-items: stretch;
        gap: 2px;
      }

      .menu {
        position: relative;
      }

      summary,
      .menu-bar__tab,
      .menu-bar__action,
      .menu__item {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        height: 100%;
        padding: 0 12px;
        border: 0;
        background: transparent;
        color: #2a2a2a;
        font: 500 0.82rem/1 'Aptos', 'Segoe UI', sans-serif;
      }

      summary {
        min-width: 54px;
        list-style: none;
        cursor: pointer;
        color: #ffffff;
        background: #217346;
      }

      summary::-webkit-details-marker {
        display: none;
      }

      .menu-bar__tab {
        position: relative;
        color: #4a4a4a;
      }

      .menu-bar__tab--active {
        font-weight: 600;
        color: #1b1b1b;
        background: #ffffff;
      }

      .menu-bar__tab--active::after {
        content: '';
        position: absolute;
        right: 8px;
        bottom: 0;
        left: 8px;
        height: 2px;
        background: #217346;
      }

      .menu-bar__action {
        margin: 5px 0;
        height: auto;
        min-width: 108px;
        border: 1px solid #c7c7c7;
        border-radius: 3px;
        background: #ffffff;
      }

      .menu-bar__action--primary {
        border-color: #8fb996;
        background: #edf6ef;
        color: #1d6f42;
      }

      .menu__panel {
        position: absolute;
        top: calc(100% + 6px);
        left: 0;
        z-index: 24;
        display: grid;
        gap: 2px;
        min-width: 190px;
        padding: 8px;
        border: 1px solid #cdcdcd;
        background: #ffffff;
        box-shadow: 0 12px 28px rgba(15, 23, 42, 0.14);
      }

      .menu__item {
        justify-content: flex-start;
        height: 32px;
        border-radius: 2px;
      }

      .menu__item:hover,
      .menu-bar__action:hover {
        background: #f3f9f4;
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
