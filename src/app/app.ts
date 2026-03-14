import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SpreadsheetWorkspaceComponent } from './features/spreadsheet/components/spreadsheet-workspace.component';

@Component({
  selector: 'app-root',
  imports: [SpreadsheetWorkspaceComponent],
  template: `<app-spreadsheet-workspace />`,
  styles: `
    :host {
      display: block;
      height: 100dvh;
      overflow: hidden;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
