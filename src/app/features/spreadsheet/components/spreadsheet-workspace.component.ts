import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormulaBarComponent } from './formula-bar.component';
import { SpreadsheetGridComponent } from './spreadsheet-grid.component';
import { SpreadsheetMenuComponent } from './spreadsheet-menu.component';
import { SpreadsheetToolbarComponent } from './spreadsheet-toolbar.component';
import { SpreadsheetFacade } from '../services/spreadsheet.facade';

@Component({
  selector: 'app-spreadsheet-workspace',
  imports: [FormulaBarComponent, SpreadsheetGridComponent, SpreadsheetMenuComponent, SpreadsheetToolbarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="workspace">
      <header class="titlebar">
        <div class="titlebar__brand">
          <div class="titlebar__logo">X</div>
          <div class="titlebar__meta">
            <strong>{{ facade.summary().name }}</strong>
          </div>
        </div>

        <span class="titlebar__status">{{ facade.status() }}</span>
      </header>

      <app-spreadsheet-menu />
      <app-spreadsheet-toolbar />
      <app-formula-bar />
      <app-spreadsheet-grid />

      <footer class="sheetbar">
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
        grid-template-rows: 48px 34px auto auto minmax(0, 1fr) 38px;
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
        align-items: center;
      }

      .titlebar__meta strong {
        font: 600 0.9rem/1.1 'Segoe UI', sans-serif;
      }

      .titlebar__status,
      .sheetbar__tabs,
      .sheetbar__status {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .sheetbar__tab {
        height: 28px;
        border: 1px solid transparent;
        border-radius: 3px;
        padding: 0 10px;
        background: transparent;
        color: inherit;
        font: 600 0.78rem/1 'Segoe UI', sans-serif;
      }

      .titlebar__status {
        font: 400 0.76rem/1 'Segoe UI', sans-serif;
        opacity: 0.92;
      }

      .sheetbar {
        display: grid;
        grid-template-columns: 1fr auto;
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

      .sheetbar__tab {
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

      .sheetbar__status {
        font: 400 0.74rem/1 'Segoe UI', sans-serif;
        color: #666666;
      }
    `,
  ],
})
export class SpreadsheetWorkspaceComponent {
  readonly facade = inject(SpreadsheetFacade);
}
