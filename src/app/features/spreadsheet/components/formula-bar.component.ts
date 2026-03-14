import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { SpreadsheetFacade } from '../services/spreadsheet.facade';

@Component({
  selector: 'app-formula-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="formula-bar">
      <label class="formula-bar__box">
        <span class="formula-bar__label">Name Box</span>
        <output>{{ facade.activeCellAddress() }}</output>
      </label>

      <label class="formula-bar__input">
        <span class="formula-bar__label">fx</span>
        <input
          type="text"
          [value]="value()"
          (focus)="facade.startEdit()"
          (input)="onInput($event)"
          (keydown.enter)="commit()"
          (keydown.escape)="facade.cancelEdit()"
        />
      </label>
    </section>
  `,
  styles: [
    `
      .formula-bar {
        display: grid;
        grid-template-columns: 110px minmax(0, 1fr);
        gap: 6px;
        align-items: center;
        padding: 6px 8px;
        border: 1px solid #c8c8c8;
        border-top: 0;
        background: #f3f3f3;
      }

      .formula-bar__box,
      .formula-bar__input {
        display: grid;
        grid-template-columns: 48px minmax(0, 1fr);
        align-items: center;
        gap: 8px;
        height: 32px;
        border: 1px solid #c3c3c3;
        border-radius: 2px;
        padding: 0 10px;
        background: #ffffff;
      }

      .formula-bar__label {
        font-size: 0.72rem;
        color: #666666;
      }

      output,
      input {
        border: 0;
        background: transparent;
        font: 400 0.84rem/1.3 'Segoe UI', sans-serif;
        color: #111111;
      }

      input:focus {
        outline: none;
      }
    `,
  ],
})
export class FormulaBarComponent {
  readonly facade = inject(SpreadsheetFacade);
  readonly value = computed(() => this.facade.editorValue());

  onInput(event: Event): void {
    this.facade.updateEditorValue((event.target as HTMLInputElement).value);
  }

  commit(): void {
    this.facade.commitEditorValue();
  }
}
