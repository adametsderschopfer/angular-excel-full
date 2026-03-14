import { Injectable, computed, signal } from '@angular/core';

export interface HistoryCommand {
  label: string;
  undo(): void;
  redo(): void;
}

@Injectable({ providedIn: 'root' })
export class UndoRedoService {
  private readonly undoStack = signal<HistoryCommand[]>([]);
  private readonly redoStack = signal<HistoryCommand[]>([]);

  readonly canUndo = computed(() => this.undoStack().length > 0);
  readonly canRedo = computed(() => this.redoStack().length > 0);

  record(command: HistoryCommand): void {
    this.undoStack.update((stack) => [...stack, command]);
    this.redoStack.set([]);
  }

  undo(): void {
    const command = this.undoStack().at(-1);
    if (!command) {
      return;
    }
    command.undo();
    this.undoStack.update((stack) => stack.slice(0, -1));
    this.redoStack.update((stack) => [...stack, command]);
  }

  redo(): void {
    const command = this.redoStack().at(-1);
    if (!command) {
      return;
    }
    command.redo();
    this.redoStack.update((stack) => stack.slice(0, -1));
    this.undoStack.update((stack) => [...stack, command]);
  }

  clear(): void {
    this.undoStack.set([]);
    this.redoStack.set([]);
  }
}
