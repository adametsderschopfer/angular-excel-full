import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { SpreadsheetFacade } from '../services/spreadsheet.facade';

type BorderPreset = 'none' | 'all' | 'top' | 'bottom' | 'left' | 'right';
type NumberFormat = 'general' | 'integer' | 'decimal' | 'currency' | 'percent' | 'date';
type BorderStylePatch = { top?: string; right?: string; bottom?: string; left?: string };

@Component({
  selector: 'app-spreadsheet-toolbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ribbon" aria-label="Excel style ribbon">
      <div class="ribbon__group ribbon__group--clipboard">
        <div class="ribbon__content ribbon__content--clipboard">
          <button type="button" class="ribbon__paste" (click)="paste()">
            <span class="ribbon__paste-icon"></span>
            <span>Paste</span>
          </button>

          <div class="ribbon__stack">
            <button type="button" class="ribbon__button" (click)="copy()">Copy</button>
            <button type="button" class="ribbon__button" (click)="cut()">Cut</button>
            <button type="button" class="ribbon__button" (click)="facade.fillSelectionDown()">Fill Down</button>
            <button type="button" class="ribbon__button" (click)="facade.clearSelectionContents()">Clear Values</button>
            <button type="button" class="ribbon__button" (click)="facade.clearSelectionFormats()">Clear Format</button>
            <button type="button" class="ribbon__button" (click)="facade.clearSelectionAll()">Clear All</button>
          </div>
        </div>
        <span class="ribbon__title">Clipboard</span>
      </div>

      <div class="ribbon__group">
        <div class="ribbon__content">
          <div class="ribbon__row">
            <select class="ribbon__select ribbon__select--font" [value]="style().fontFamily ?? defaultFont" (change)="applyFontFamily($event)">
              @for (font of fonts; track font) {
                <option [value]="font">{{ font }}</option>
              }
            </select>
            <select class="ribbon__select ribbon__select--size" [value]="fontSizeValue()" (change)="applyFontSize($event)">
              @for (size of fontSizes; track size) {
                <option [value]="size">{{ size }}</option>
              }
            </select>
            <button type="button" class="ribbon__button ribbon__button--mini" (click)="shiftFontSize(-1)">-</button>
            <button type="button" class="ribbon__button ribbon__button--mini" (click)="shiftFontSize(1)">+</button>
          </div>

          <div class="ribbon__row">
            <button type="button" class="ribbon__button ribbon__button--icon" [class.is-active]="style().fontWeight === 'bold'" (click)="toggleBold()">B</button>
            <button type="button" class="ribbon__button ribbon__button--icon ribbon__button--italic" [class.is-active]="style().italic" (click)="toggleItalic()">I</button>
            <button type="button" class="ribbon__button ribbon__button--icon ribbon__button--underline" [class.is-active]="style().underline" (click)="toggleUnderline()">U</button>
            <select class="ribbon__select ribbon__select--border" [value]="selectedBorderPreset()" (change)="applyBorderPreset($event)">
              <option value="none">No Border</option>
              <option value="all">All Borders</option>
              <option value="top">Top Border</option>
              <option value="bottom">Bottom Border</option>
              <option value="left">Left Border</option>
              <option value="right">Right Border</option>
            </select>
          </div>
        </div>
        <span class="ribbon__title">Font</span>
      </div>

      <div class="ribbon__group">
        <div class="ribbon__content">
          <div class="ribbon__row">
            <button type="button" class="ribbon__button" [class.is-active]="style().textAlign === 'left'" (click)="applyAlign('left')">Left</button>
            <button type="button" class="ribbon__button" [class.is-active]="style().textAlign === 'center'" (click)="applyAlign('center')">Center</button>
            <button type="button" class="ribbon__button" [class.is-active]="style().textAlign === 'right'" (click)="applyAlign('right')">Right</button>
          </div>

          <div class="ribbon__row">
            <button type="button" class="ribbon__button" [class.is-active]="style().verticalAlign === 'top'" (click)="applyVerticalAlign('top')">Top</button>
            <button type="button" class="ribbon__button" [class.is-active]="(style().verticalAlign ?? 'middle') === 'middle'" (click)="applyVerticalAlign('middle')">Middle</button>
            <button type="button" class="ribbon__button" [class.is-active]="style().verticalAlign === 'bottom'" (click)="applyVerticalAlign('bottom')">Bottom</button>
            <button type="button" class="ribbon__button" [class.is-active]="!!style().wrapText" (click)="toggleWrap()">Wrap</button>
          </div>
        </div>
        <span class="ribbon__title">Alignment</span>
      </div>

      <div class="ribbon__group">
        <div class="ribbon__content">
          <div class="ribbon__row">
            <select class="ribbon__select ribbon__select--number" [value]="style().numberFormat ?? 'general'" (change)="applyNumberFormat($event)">
              <option value="general">General</option>
              <option value="integer">Integer</option>
              <option value="decimal">Decimal</option>
              <option value="currency">Currency</option>
              <option value="percent">Percent</option>
              <option value="date">Date</option>
            </select>
          </div>

          <div class="ribbon__row">
            <button type="button" class="ribbon__button ribbon__button--icon" (click)="setNumberFormat('currency')">$</button>
            <button type="button" class="ribbon__button ribbon__button--icon" (click)="setNumberFormat('percent')">%</button>
            <button type="button" class="ribbon__button ribbon__button--icon" (click)="setNumberFormat('decimal')">.00</button>
            <button type="button" class="ribbon__button" (click)="setNumberFormat('date')">Date</button>
          </div>
        </div>
        <span class="ribbon__title">Number</span>
      </div>

      <div class="ribbon__group">
        <div class="ribbon__content">
          <div class="ribbon__row">
            <span class="ribbon__label">Fill</span>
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
            <input class="ribbon__color-input" type="color" [value]="normalizeColor(style().backgroundColor, '#ffffff')" (input)="applyFillColor($event)" />
          </div>

          <div class="ribbon__row">
            <span class="ribbon__label">Text</span>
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
            <input class="ribbon__color-input" type="color" [value]="normalizeColor(style().color, '#111111')" (input)="applyTextColor($event)" />
          </div>
        </div>
        <span class="ribbon__title">Colors</span>
      </div>
    </section>
  `,
  styles: [
    `
      .ribbon {
        display: flex;
        gap: 0;
        overflow-x: auto;
        padding: 6px 8px 4px;
        border-bottom: 1px solid #d0d0d0;
        background: linear-gradient(#fbfbfb, #f2f2f2);
      }

      .ribbon__group {
        display: grid;
        grid-template-rows: 1fr 18px;
        flex: 0 0 auto;
        min-width: max-content;
        padding: 0 10px;
        border-right: 1px solid #d8d8d8;
      }

      .ribbon__group:last-child {
        border-right: 0;
      }

      .ribbon__group--clipboard {
        min-width: 300px;
      }

      .ribbon__content {
        display: grid;
        gap: 6px;
        align-content: start;
        min-height: 74px;
      }

      .ribbon__content--clipboard {
        grid-template-columns: 92px 1fr;
        gap: 8px;
      }

      .ribbon__stack {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 6px;
      }

      .ribbon__row,
      .ribbon__palette {
        display: flex;
        align-items: center;
        gap: 5px;
      }

      .ribbon__title {
        align-self: end;
        justify-self: stretch;
        border-top: 1px solid #e0e0e0;
        color: #6d6d6d;
        font: 500 0.68rem/18px 'Segoe UI', sans-serif;
        text-align: center;
      }

      .ribbon__label {
        width: 32px;
        color: #666666;
        font: 600 0.72rem/1 'Segoe UI', sans-serif;
      }

      .ribbon__paste,
      .ribbon__button,
      .ribbon__select,
      .ribbon__color-input {
        height: 28px;
        border: 1px solid #c9c9c9;
        border-radius: 2px;
        background: linear-gradient(#ffffff, #f8f8f8);
        color: #222222;
        font: 600 0.77rem/1 'Aptos', 'Segoe UI', sans-serif;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.7);
      }

      .ribbon__paste {
        display: grid;
        place-items: center;
        gap: 4px;
        height: 62px;
        padding: 6px 0;
        font-size: 0.82rem;
      }

      .ribbon__paste-icon {
        width: 20px;
        height: 16px;
        border: 1px solid #7a7a7a;
        border-top-width: 4px;
        border-radius: 2px;
        background: linear-gradient(#ffffff, #f1f1f1);
      }

      .ribbon__button {
        min-width: 34px;
        padding: 0 10px;
      }

      .ribbon__button--icon {
        min-width: 30px;
        padding: 0 8px;
      }

      .ribbon__button--mini {
        min-width: 26px;
        padding: 0;
      }

      .ribbon__button--italic {
        font-style: italic;
      }

      .ribbon__button--underline {
        text-decoration: underline;
      }

      .ribbon__button:hover,
      .ribbon__paste:hover,
      .ribbon__select:hover {
        border-color: #b2b2b2;
        background: linear-gradient(#ffffff, #f0f0f0);
      }

      .ribbon__button.is-active,
      .ribbon__swatch.is-active,
      .ribbon__select:focus {
        border-color: #217346;
        box-shadow: inset 0 0 0 1px #217346;
      }

      .ribbon__select {
        padding: 0 9px;
      }

      .ribbon__select--font {
        width: 132px;
      }

      .ribbon__select--size {
        width: 56px;
      }

      .ribbon__select--border {
        width: 112px;
      }

      .ribbon__select--number {
        width: 110px;
      }

      .ribbon__palette {
        gap: 4px;
      }

      .ribbon__swatch {
        width: 18px;
        height: 18px;
        border: 1px solid #adadad;
        border-radius: 2px;
      }

      .ribbon__swatch--text::after {
        content: 'A';
        display: grid;
        place-items: center;
        width: 100%;
        height: 100%;
        color: #ffffff;
        font: 700 0.68rem/1 'Segoe UI', sans-serif;
        mix-blend-mode: difference;
      }

      .ribbon__color-input {
        width: 30px;
        padding: 0;
      }
    `,
  ],
})
export class SpreadsheetToolbarComponent {
  readonly facade = inject(SpreadsheetFacade);
  readonly style = computed(() => this.facade.activeCellStyle());
  readonly fontSizeValue = computed(() => `${this.style().fontSize ?? 12}`);
  readonly defaultFont = 'Aptos';
  readonly fonts = ['Aptos', 'Calibri', 'Arial', 'Verdana', 'Georgia', 'Times New Roman', 'Consolas'];
  readonly fontSizes = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36];
  readonly fillColors = ['#ffffff', '#fff2cc', '#e2f0d9', '#d9eaf7', '#fce4d6', '#eadcf8', '#fde9d9'];
  readonly textColors = ['#111111', '#0563c1', '#9e480e', '#c00000', '#217346', '#7030a0', '#7f6000'];

  async copy(): Promise<void> {
    await this.facade.copySelectionToClipboard();
  }

  async cut(): Promise<void> {
    await this.facade.cutSelectionToClipboard();
  }

  async paste(): Promise<void> {
    await this.facade.pasteFromClipboard();
  }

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

  toggleWrap(): void {
    this.facade.applyStyleToSelection({ wrapText: !this.style().wrapText });
  }

  shiftFontSize(delta: number): void {
    const current = this.style().fontSize ?? 12;
    const next = Math.max(8, Math.min(72, current + delta));
    this.facade.applyStyleToSelection({ fontSize: next });
  }

  applyFontFamily(event: Event): void {
    this.facade.applyStyleToSelection({ fontFamily: (event.target as HTMLSelectElement).value });
  }

  applyFontSize(event: Event): void {
    this.facade.applyStyleToSelection({ fontSize: Number((event.target as HTMLSelectElement).value) });
  }

  applyAlign(value: 'left' | 'center' | 'right'): void {
    this.facade.applyStyleToSelection({ textAlign: value });
  }

  applyVerticalAlign(value: 'top' | 'middle' | 'bottom'): void {
    this.facade.applyStyleToSelection({ verticalAlign: value });
  }

  applyBorderPreset(event: Event): void {
    this.setBorderPreset((event.target as HTMLSelectElement).value as BorderPreset);
  }

  setBorderPreset(preset: BorderPreset): void {
    const border = '1px solid #b7b7b7';
    const patches: Record<BorderPreset, BorderStylePatch> = {
      none: {},
      all: { top: border, right: border, bottom: border, left: border },
      top: { top: border },
      bottom: { bottom: border },
      left: { left: border },
      right: { right: border },
    };
    this.facade.applyStyleToSelection({ border: patches[preset] });
  }

  selectedBorderPreset(): BorderPreset {
    const border = this.style().border;
    if (!border || Object.keys(border).length === 0) {
      return 'none';
    }
    if (border.top && border.right && border.bottom && border.left) {
      return 'all';
    }
    if (border.top && !border.right && !border.bottom && !border.left) {
      return 'top';
    }
    if (!border.top && !border.right && border.bottom && !border.left) {
      return 'bottom';
    }
    if (!border.top && !border.right && !border.bottom && border.left) {
      return 'left';
    }
    if (!border.top && border.right && !border.bottom && !border.left) {
      return 'right';
    }
    return 'all';
  }

  applyNumberFormat(event: Event): void {
    this.setNumberFormat((event.target as HTMLSelectElement).value as NumberFormat);
  }

  setNumberFormat(value: NumberFormat): void {
    this.facade.applyStyleToSelection({ numberFormat: value });
  }

  applyFillColor(event: Event): void {
    this.facade.applyStyleToSelection({ backgroundColor: (event.target as HTMLInputElement).value });
  }

  applyTextColor(event: Event): void {
    this.facade.applyStyleToSelection({ color: (event.target as HTMLInputElement).value });
  }

  normalizeColor(value: string | undefined, fallback: string): string {
    return value && /^#(?:[0-9a-f]{3}){1,2}$/i.test(value) ? value : fallback;
  }
}
