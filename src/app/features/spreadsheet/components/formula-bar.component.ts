import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { FunctionSuggestionsComponent } from './function-suggestions.component';
import { SpreadsheetFacade } from '../services/spreadsheet.facade';

@Component({
  selector: 'app-formula-bar',
  imports: [FunctionSuggestionsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="formula-bar">
      <label class="formula-bar__box">
        <span class="formula-bar__caption">Name Box</span>
        <output>{{ facade.activeCellAddress() }}</output>
      </label>

      <button type="button" class="formula-bar__fx">fx</button>

      <label class="formula-bar__input">
        <div class="formula-bar__editor">
          <input
            #formulaInput
            type="text"
            [value]="value()"
            (focus)="facade.startEdit(undefined, 'formula')"
            (blur)="facade.commitEditorValue()"
            (input)="onInput($event)"
            (click)="captureCursor($event)"
            (keyup)="captureCursor($event)"
            (keydown)="onKeydown($event)"
          />

          @if (facade.editingSurface() === 'formula' && facade.functionSuggestions().length > 0) {
            <div class="formula-bar__hints">
              <app-function-suggestions
                [suggestions]="facade.functionSuggestions()"
                [activeIndex]="facade.activeFunctionSuggestionIndex()"
                (choose)="onSuggestionChosen($event)"
              />
            </div>
          }
        </div>
      </label>
    </section>
  `,
  styles: [
    `
      .formula-bar {
        display: grid;
        grid-template-columns: 82px 32px minmax(0, 1fr);
        gap: 6px;
        align-items: center;
        padding: 5px 8px;
        border-bottom: 1px solid #d0d0d0;
        background: #f3f3f3;
      }

      .formula-bar__box,
      .formula-bar__input,
      .formula-bar__fx {
        min-height: 28px;
        border: 1px solid #c8c8c8;
        background: #ffffff;
        color: #202020;
      }

      .formula-bar__box {
        display: grid;
        grid-template-columns: 1fr;
        gap: 1px;
        padding: 3px 8px;
      }

      .formula-bar__caption {
        color: #6e6e6e;
        font: 500 0.64rem/1 'Segoe UI', sans-serif;
      }

      .formula-bar__fx {
        display: grid;
        place-items: center;
        padding: 0;
        font: 700 0.88rem/1 Georgia, serif;
      }

      .formula-bar__input {
        display: block;
        padding: 0 8px;
      }

      .formula-bar__editor {
        position: relative;
        min-width: 0;
      }

      output,
      input {
        width: 100%;
        height: 26px;
        border: 0;
        background: transparent;
        color: #101010;
        font: 400 0.84rem/1.2 'Aptos', 'Segoe UI', sans-serif;
      }

      .formula-bar__hints {
        position: absolute;
        top: calc(100% + 4px);
        left: -1px;
        z-index: 12;
      }

      input:focus {
        outline: none;
      }
    `,
  ],
})
export class FormulaBarComponent {
  readonly facade = inject(SpreadsheetFacade);
  readonly formulaInputRef = viewChild.required<ElementRef<HTMLInputElement>>('formulaInput');
  readonly value = computed(() => this.facade.editorValue());

  onInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.facade.updateEditorValue(input.value, input.selectionStart ?? input.value.length);
  }

  captureCursor(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.facade.updateEditorCursor(input.selectionStart ?? input.value.length);
  }

  onKeydown(event: KeyboardEvent): void {
    const suggestionsVisible = this.facade.functionSuggestions().length > 0;

    if (suggestionsVisible && event.key === 'ArrowDown') {
      event.preventDefault();
      this.facade.moveFunctionSuggestion(1);
      return;
    }

    if (suggestionsVisible && event.key === 'ArrowUp') {
      event.preventDefault();
      this.facade.moveFunctionSuggestion(-1);
      return;
    }

    if (suggestionsVisible && (event.key === 'Enter' || event.key === 'Tab')) {
      event.preventDefault();
      this.applyHighlightedSuggestion();
      return;
    }

    if (event.key === 'Enter') {
      this.facade.commitEditorValue();
      return;
    }

    if (event.key === 'Escape') {
      this.facade.cancelEdit();
    }
  }

  onSuggestionChosen(name: string): void {
    const suggestions = this.facade.functionSuggestions();
    const index = suggestions.findIndex((suggestion) => suggestion.name === name);
    if (index >= 0) {
      this.facade.activeFunctionSuggestionIndex.set(index);
    }
    this.applyHighlightedSuggestion();
  }

  private applyHighlightedSuggestion(): void {
    const cursor = this.facade.applyFunctionSuggestionByIndex();
    if (cursor === null) {
      return;
    }

    queueMicrotask(() => {
      const input = this.formulaInputRef().nativeElement;
      input.focus();
      input.setSelectionRange(cursor, cursor);
    });
  }
}
