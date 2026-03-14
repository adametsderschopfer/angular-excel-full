import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { SpreadsheetFacade } from '../services/spreadsheet.facade';

@Component({
  selector: 'app-spreadsheet-toolbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ribbon">
      <div class="ribbon__group">
        <span class="ribbon__title">Clipboard</span>
        <button type="button" class="ribbon__button ribbon__button--wide" (click)="facade.clearSelectionContents()">
          Clear
        </button>
      </div>

      <div class="ribbon__group">
        <span class="ribbon__title">Font</span>
        <div class="ribbon__row">
          <button type="button" class="ribbon__button" [class.is-active]="style().fontWeight === 'bold'" (click)="toggleBold()">
            B
          </button>
          <button type="button" class="ribbon__button ribbon__button--italic" [class.is-active]="style().italic" (click)="toggleItalic()">
            I
          </button>
          <button type="button" class="ribbon__button ribbon__button--underline" [class.is-active]="style().underline" (click)="toggleUnderline()">
            U
          </button>
        </div>
      </div>

      <div class="ribbon__group">
        <span class="ribbon__title">Alignment</span>
        <div class="ribbon__row">
          <button type="button" class="ribbon__button" [class.is-active]="style().textAlign === 'left'" (click)="applyAlign('left')">
            Left
          </button>
          <button type="button" class="ribbon__button" [class.is-active]="style().textAlign === 'center'" (click)="applyAlign('center')">
            Center
          </button>
          <button type="button" class="ribbon__button" [class.is-active]="style().textAlign === 'right'" (click)="applyAlign('right')">
            Right
          </button>
        </div>
      </div>

      <div class="ribbon__group">
        <span class="ribbon__title">Number</span>
        <select class="ribbon__select" [value]="style().numberFormat ?? 'general'" (change)="applyNumberFormat($event)">
          <option value="general">General</option>
          <option value="integer">Integer</option>
          <option value="decimal">Decimal</option>
          <option value="currency">Currency</option>
          <option value="percent">Percent</option>
          <option value="date">Date</option>
        </select>
      </div>

      <div class="ribbon__group">
        <span class="ribbon__title">Fill</span>
        <div class="ribbon__palette">
          @for (color of fillColors; track color) {
            <button
              type="button"
              class="ribbon__swatch"
              [class.is-active]="style().backgroundColor === color"
              [style.background]="color"
              (click)="facade.applyStyleToSelection({ backgroundColor: color })"
            ></button>
          }
        </div>
      </div>

      <div class="ribbon__group">
        <span class="ribbon__title">Text</span>
        <div class="ribbon__palette">
          @for (color of textColors; track color) {
            <button
              type="button"
              class="ribbon__swatch ribbon__swatch--text"
              [class.is-active]="style().color === color"
              [style.background]="color"
              (click)="facade.applyStyleToSelection({ color: color })"
            ></button>
          }
        </div>
      </div>
    </section>
  `,
  styles: [
    `
      .ribbon {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        padding: 8px 12px;
        border: 1px solid #c8c8c8;
        border-top: 0;
        background: #f3f3f3;
      }

      .ribbon__group {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: max-content;
        padding: 4px 10px 6px;
        border-right: 1px solid #d8d8d8;
      }

      .ribbon__group:last-child {
        border-right: 0;
      }

      .ribbon__title {
        font: 600 0.7rem/1 'Segoe UI', sans-serif;
        color: #5f5f5f;
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }

      .ribbon__row,
      .ribbon__palette {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .ribbon__button,
      .ribbon__select {
        height: 30px;
        border: 1px solid #c4c4c4;
        border-radius: 2px;
        background: #fff;
        color: #202020;
        font: 600 0.82rem/1 'Segoe UI', sans-serif;
      }

      .ribbon__button {
        min-width: 30px;
        padding: 0 10px;
      }

      .ribbon__button--wide {
        min-width: 68px;
      }

      .ribbon__button--italic {
        font-style: italic;
      }

      .ribbon__button--underline {
        text-decoration: underline;
      }

      .ribbon__button.is-active,
      .ribbon__swatch.is-active,
      .ribbon__select:focus {
        border-color: #217346;
        box-shadow: inset 0 0 0 1px #217346;
      }

      .ribbon__select {
        padding: 0 10px;
      }

      .ribbon__swatch {
        width: 22px;
        height: 22px;
        border: 1px solid #b7b7b7;
        border-radius: 2px;
      }

      .ribbon__swatch--text::after {
        content: 'A';
        display: grid;
        place-items: center;
        width: 100%;
        height: 100%;
        font: 700 0.74rem/1 'Segoe UI', sans-serif;
        color: #fff;
        mix-blend-mode: difference;
      }
    `,
  ],
})
export class SpreadsheetToolbarComponent {
  readonly facade = inject(SpreadsheetFacade);
  readonly style = computed(() => this.facade.activeCellStyle());
  readonly fillColors = ['#ffffff', '#fff2cc', '#e2f0d9', '#d9eaf7', '#fce4d6'];
  readonly textColors = ['#111111', '#0563c1', '#9e480e', '#c00000', '#217346'];

  toggleBold(): void {
    this.facade.applyStyleToSelection({
      fontWeight: this.style().fontWeight === 'bold' ? 'normal' : 'bold',
    });
  }

  toggleItalic(): void {
    this.facade.applyStyleToSelection({ italic: !this.style().italic });
  }

  toggleUnderline(): void {
    this.facade.applyStyleToSelection({ underline: !this.style().underline });
  }

  applyAlign(value: 'left' | 'center' | 'right'): void {
    this.facade.applyStyleToSelection({ textAlign: value });
  }

  applyNumberFormat(event: Event): void {
    this.facade.applyStyleToSelection({
      numberFormat: (event.target as HTMLSelectElement).value as
        | 'general'
        | 'integer'
        | 'decimal'
        | 'currency'
        | 'percent'
        | 'date',
    });
  }
}
