import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FunctionSuggestion } from '../utils/function-autocomplete.util';

@Component({
  selector: 'app-function-suggestions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="function-hints" role="listbox">
      @for (suggestion of suggestions(); track suggestion.name; let index = $index) {
        <button
          type="button"
          class="function-hints__item"
          [class.is-active]="index === activeIndex()"
          (mousedown)="pick($event, suggestion.name)"
        >
          <span class="function-hints__name">{{ suggestion.name }}</span>
          <span class="function-hints__signature">{{ suggestion.signature }}</span>
          <span class="function-hints__description">{{ suggestion.description }}</span>
        </button>
      }
    </div>
  `,
  styles: [
    `
      .function-hints {
        display: grid;
        gap: 1px;
        min-width: 280px;
        border: 1px solid #c9c9c9;
        background: #d7d7d7;
        box-shadow: 0 10px 24px rgba(15, 23, 42, 0.14);
      }

      .function-hints__item {
        display: grid;
        gap: 2px;
        padding: 8px 10px;
        border: 0;
        background: #ffffff;
        text-align: left;
      }

      .function-hints__item.is-active {
        background: #edf6ef;
      }

      .function-hints__name {
        font: 700 0.76rem/1 'Segoe UI', sans-serif;
        color: #217346;
      }

      .function-hints__signature {
        font: 600 0.72rem/1.2 'Segoe UI', sans-serif;
        color: #444444;
      }

      .function-hints__description {
        font: 400 0.72rem/1.25 'Segoe UI', sans-serif;
        color: #666666;
      }
    `,
  ],
})
export class FunctionSuggestionsComponent {
  readonly suggestions = input.required<FunctionSuggestion[]>();
  readonly activeIndex = input(0);
  readonly choose = output<string>();

  pick(event: MouseEvent, name: string): void {
    event.preventDefault();
    this.choose.emit(name);
  }
}
