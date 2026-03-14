import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { SpreadsheetFacade } from '../services/spreadsheet.facade';

@Component({
  selector: 'app-formula-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="formula-bar">
      <label class="formula-bar__box">
        <span class="formula-bar__label">Name</span>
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
        grid-template-columns: 120px minmax(0, 1fr);
        gap: 12px;
        align-items: center;
      }

      .formula-bar__box,
      .formula-bar__input {
        display: grid;
        grid-template-columns: 48px minmax(0, 1fr);
        align-items: center;
        gap: 10px;
        border: 1px solid rgba(27, 31, 35, 0.12);
        border-radius: 12px;
        padding: 10px 12px;
        background: rgba(255, 255, 255, 0.88);
      }

      .formula-bar__label {
        font-size: 0.72rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: #59657a;
      }

      output,
      input {
        border: 0;
        background: transparent;
        font: 500 0.95rem/1.3 'IBM Plex Sans', 'Segoe UI', sans-serif;
        color: #10203b;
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

