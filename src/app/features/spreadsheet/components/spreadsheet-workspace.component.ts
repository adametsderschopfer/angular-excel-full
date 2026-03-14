import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormulaBarComponent } from './formula-bar.component';
import { SpreadsheetGridComponent } from './spreadsheet-grid.component';
import { SpreadsheetFacade } from '../services/spreadsheet.facade';

@Component({
  selector: 'app-spreadsheet-workspace',
  imports: [FormulaBarComponent, SpreadsheetGridComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="workspace">
      <header class="workspace__header">
        <div>
          <p class="workspace__eyebrow">Angular Spreadsheet Studio</p>
          <h1>Client-side Excel clone foundation</h1>
          <p>
            Standalone Angular UI, pure TypeScript spreadsheet engine, sparse storage, formula parsing,
            incremental recalculation, CSV/XLSX import/export and IndexedDB autosave.
          </p>
        </div>

        <div class="workspace__actions">
          <button type="button" (click)="downloadCsv()">Export CSV</button>
          <button type="button" (click)="downloadXlsx()">Export XLSX</button>
          <button type="button" (click)="facade.saveNow()">Save</button>
          <button type="button" (click)="facade.addSheet()">New sheet</button>
        </div>
      </header>

      <section class="workspace__sheets">
        @for (sheet of facade.summary().sheets; track sheet.id) {
          <button
            type="button"
            class="sheet-tab"
            [class.sheet-tab--active]="sheet.id === facade.summary().activeSheetId"
            (click)="facade.setActiveSheet(sheet.id)"
          >
            {{ sheet.name }}
          </button>
        }
      </section>

      <app-formula-bar />
      <app-spreadsheet-grid />

      <footer class="workspace__footer">
        <label class="upload">
          <input type="file" accept=".csv" (change)="importCsv($event)" />
          Import CSV
        </label>
        <label class="upload">
          <input type="file" accept=".xlsx,.xlsm,.xls" (change)="importXlsx($event)" />
          Import XLSX
        </label>
        <span>Use arrows, Enter, F2, Ctrl/Cmd+C, Ctrl/Cmd+V, Ctrl/Cmd+Z.</span>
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
        height: 100dvh;
        display: grid;
        grid-template-rows: auto auto auto minmax(0, 1fr) auto;
        gap: 16px;
        padding: 24px;
        overflow: hidden;
        background:
          radial-gradient(circle at top left, rgba(238, 184, 107, 0.25), transparent 26%),
          linear-gradient(180deg, #f2f5f8 0%, #e7ecf2 38%, #dde5ed 100%);
      }

      .workspace__header {
        display: flex;
        justify-content: space-between;
        gap: 32px;
        align-items: start;
      }

      .workspace__header h1 {
        margin: 0 0 8px;
        font: 700 clamp(1.8rem, 4vw, 3.2rem) / 0.95 'Space Grotesk', 'Segoe UI', sans-serif;
        letter-spacing: -0.04em;
        color: #10203b;
      }

      .workspace__header p {
        margin: 0;
        max-width: 900px;
        color: #536276;
        font: 500 0.98rem/1.6 'IBM Plex Sans', 'Segoe UI', sans-serif;
      }

      .workspace__eyebrow {
        margin-bottom: 10px;
        color: #0f6d58;
        text-transform: uppercase;
        letter-spacing: 0.18em;
        font-size: 0.76rem;
      }

      .workspace__actions,
      .workspace__sheets,
      .workspace__footer {
        display: flex;
        gap: 12px;
        flex-wrap: wrap;
        align-items: center;
      }

      button,
      .upload {
        border: 1px solid rgba(27, 31, 35, 0.12);
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.92);
        color: #10203b;
        padding: 11px 16px;
        font: 600 0.88rem/1 'IBM Plex Sans', 'Segoe UI', sans-serif;
        cursor: pointer;
      }

      .sheet-tab--active {
        background: #107c5a;
        color: #fff;
      }

      .workspace__footer {
        justify-content: space-between;
        color: #536276;
        font: 500 0.84rem/1.4 'IBM Plex Sans', 'Segoe UI', sans-serif;
      }

      .upload input {
        display: none;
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
