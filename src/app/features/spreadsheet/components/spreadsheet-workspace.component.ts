import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormulaBarComponent } from './formula-bar.component';
import { SpreadsheetGridComponent } from './spreadsheet-grid.component';
import { SpreadsheetToolbarComponent } from './spreadsheet-toolbar.component';
import { SpreadsheetFacade } from '../services/spreadsheet.facade';

@Component({
  selector: 'app-spreadsheet-workspace',
  imports: [FormulaBarComponent, SpreadsheetGridComponent, SpreadsheetToolbarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="workspace">
      <header class="titlebar">
        <div class="titlebar__brand">
          <div class="titlebar__logo">X</div>
          <div class="titlebar__meta">
            <strong>{{ facade.summary().name }}</strong>
            <span>{{ facade.status() }}</span>
          </div>
        </div>

        <div class="titlebar__actions">
          <button type="button" class="titlebar__action" (click)="facade.saveNow()">Save</button>
          <button type="button" class="titlebar__action" (click)="downloadCsv()">CSV</button>
          <button type="button" class="titlebar__action" (click)="downloadXlsx()">XLSX</button>
        </div>
      </header>

      <app-spreadsheet-toolbar />
      <app-formula-bar />
      <app-spreadsheet-grid />

      <footer class="sheetbar">
        <label class="sheetbar__upload">
          <input type="file" accept=".csv" (change)="importCsv($event)" />
          Import CSV
        </label>
        <label class="sheetbar__upload">
          <input type="file" accept=".xlsx,.xlsm,.xls" (change)="importXlsx($event)" />
          Import XLSX
        </label>

        <div class="sheetbar__tabs">
          @for (sheet of facade.summary().sheets; track sheet.id) {
            <button
              type="button"
              class="sheetbar__tab"
              [class.sheetbar__tab--active]="sheet.id === facade.summary().activeSheetId"
              (click)="facade.setActiveSheet(sheet.id)"
            >
              {{ sheet.name }}
            </button>
          }
          <button type="button" class="sheetbar__tab sheetbar__tab--add" (click)="facade.addSheet()">+</button>
        </div>

        <div class="sheetbar__status">
          <span>{{ facade.activeCellAddress() }}</span>
          <span>{{ facade.activeSheet().rowCount }}R x {{ facade.activeSheet().colCount }}C</span>
        </div>
      </footer>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100dvh;
        overflow: hidden;
      }

      .workspace {
        display: grid;
        grid-template-rows: 48px auto auto minmax(0, 1fr) 38px;
        height: 100%;
        background: #ffffff;
      }

      .titlebar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 0 14px;
        background: #217346;
        color: #ffffff;
      }

      .titlebar__brand {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .titlebar__logo {
        display: grid;
        place-items: center;
        width: 28px;
        height: 28px;
        border-radius: 4px;
        background: rgba(255, 255, 255, 0.14);
        font: 700 0.95rem/1 'Segoe UI', sans-serif;
      }

      .titlebar__meta {
        display: flex;
        flex-direction: column;
        gap: 1px;
      }

      .titlebar__meta strong {
        font: 600 0.9rem/1.1 'Segoe UI', sans-serif;
      }

      .titlebar__meta span {
        font: 400 0.74rem/1 'Segoe UI', sans-serif;
        opacity: 0.88;
      }

      .titlebar__actions,
      .sheetbar__tabs,
      .sheetbar__status {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .titlebar__action,
      .sheetbar__tab,
      .sheetbar__upload {
        height: 28px;
        border: 1px solid transparent;
        border-radius: 3px;
        padding: 0 10px;
        background: transparent;
        color: inherit;
        font: 600 0.78rem/1 'Segoe UI', sans-serif;
      }

      .titlebar__action {
        background: rgba(255, 255, 255, 0.12);
        color: #ffffff;
      }

      .sheetbar {
        display: grid;
        grid-template-columns: auto 1fr auto;
        align-items: center;
        gap: 12px;
        min-height: 0;
        padding: 0 10px;
        border-top: 1px solid #d4d4d4;
        background: #f3f3f3;
        color: #333333;
      }

      .sheetbar__tabs {
        overflow: auto;
        min-width: 0;
      }

      .sheetbar__tab,
      .sheetbar__upload {
        border-color: #c5c5c5;
        background: #ffffff;
        color: #222222;
      }

      .sheetbar__tab--active {
        border-bottom: 2px solid #217346;
        color: #217346;
      }

      .sheetbar__tab--add {
        width: 28px;
        padding: 0;
      }

      .sheetbar__upload input {
        display: none;
      }

      .sheetbar__status {
        font: 400 0.74rem/1 'Segoe UI', sans-serif;
        color: #666666;
      }
    `,
  ],
})
export class SpreadsheetWorkspaceComponent {
  readonly facade = inject(SpreadsheetFacade);

  async importCsv(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) {
      await this.facade.importCsv(file);
    }
  }

  async importXlsx(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) {
      await this.facade.importXlsx(file);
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
