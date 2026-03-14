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
        <div class="titlebar__quick">
          <div class="titlebar__logo">X</div>
          <button type="button" class="titlebar__tool" title="Save" (click)="facade.saveNow()">Save</button>
          <button type="button" class="titlebar__tool" title="Undo" [disabled]="!facade.canUndo()" (click)="facade.undo()">Undo</button>
          <button type="button" class="titlebar__tool" title="Redo" [disabled]="!facade.canRedo()" (click)="facade.redo()">Redo</button>
        </div>

        <div class="titlebar__name">{{ facade.summary().name }}</div>
        @if (facade.status()) {
          <div class="titlebar__status">{{ facade.status() }}</div>
        } @else {
          <div></div>
        }
      </header>

      <app-spreadsheet-menu />
      <app-spreadsheet-toolbar />
      <app-formula-bar />
      <app-spreadsheet-grid />

      <footer class="sheetbar">
        <div class="sheetbar__nav">Sheet</div>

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
          <span>{{ facade.activeSheet().rowCount }}R × {{ facade.activeSheet().colCount }}C</span>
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
        grid-template-rows: 40px 38px auto auto minmax(0, 1fr) 34px;
        height: 100%;
        background: #ffffff;
      }

      .titlebar {
        display: grid;
        grid-template-columns: 1fr auto 1fr;
        align-items: center;
        gap: 12px;
        padding: 0 12px;
        background: linear-gradient(#217346, #1b6a3e);
        color: #ffffff;
      }

      .titlebar__quick,
      .sheetbar__tabs,
      .sheetbar__status {
        display: flex;
        align-items: center;
        gap: 4px;
      }

      .titlebar__logo {
        display: grid;
        place-items: center;
        width: 24px;
        height: 24px;
        border-radius: 4px;
        background: rgba(255, 255, 255, 0.14);
        font: 700 0.9rem/1 'Segoe UI', sans-serif;
      }

      .titlebar__tool {
        height: 24px;
        border: 0;
        border-radius: 3px;
        padding: 0 8px;
        background: rgba(255, 255, 255, 0.12);
        color: #ffffff;
        font: 600 0.72rem/1 'Segoe UI', sans-serif;
      }

      .titlebar__tool[disabled] {
        opacity: 0.45;
      }

      .titlebar__name {
        justify-self: center;
        font: 600 0.86rem/1 'Aptos', 'Segoe UI', sans-serif;
      }

      .titlebar__status {
        justify-self: end;
        font: 400 0.72rem/1 'Segoe UI', sans-serif;
        opacity: 0.92;
      }

      .sheetbar {
        display: grid;
        grid-template-columns: auto 1fr auto;
        align-items: center;
        gap: 8px;
        padding: 0 8px;
        border-top: 1px solid #d4d4d4;
        background: linear-gradient(#f5f5f5, #eeeeee);
        color: #333333;
      }

      .sheetbar__nav {
        display: grid;
        place-items: center;
        width: 40px;
        height: 100%;
        color: #666666;
        font: 600 0.72rem/1 'Segoe UI', sans-serif;
      }

      .sheetbar__tabs {
        min-width: 0;
        overflow: auto;
      }

      .sheetbar__tab {
        height: 24px;
        border: 1px solid #c9c9c9;
        border-bottom-color: #bdbdbd;
        border-radius: 4px 4px 0 0;
        padding: 0 12px;
        background: linear-gradient(#ffffff, #f7f7f7);
        color: #333333;
        font: 600 0.74rem/1 'Segoe UI', sans-serif;
      }

      .sheetbar__tab--active {
        border-top: 2px solid #217346;
        border-bottom-color: #ffffff;
        background: #ffffff;
        color: #217346;
      }

      .sheetbar__tab--add {
        width: 28px;
        padding: 0;
      }

      .sheetbar__status {
        color: #666666;
        font: 400 0.72rem/1 'Segoe UI', sans-serif;
      }
    `,
  ],
})
export class SpreadsheetWorkspaceComponent {
  readonly facade = inject(SpreadsheetFacade);
}
