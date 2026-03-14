import { DestroyRef, Injectable, inject } from '@angular/core';
import { SerializedWorkbook } from '../../../core/spreadsheet/models/spreadsheet.types';

interface WorkerRequest {
  id: string;
  type: 'recalculate';
  workbook: SerializedWorkbook;
}

interface WorkerResponse {
  id: string;
  workbook?: SerializedWorkbook;
  error?: string;
}

@Injectable({ providedIn: 'root' })
export class SpreadsheetWorkerService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly worker =
    typeof Worker !== 'undefined'
      ? new Worker(new URL('../../../workers/spreadsheet.worker', import.meta.url), { type: 'module' })
      : null;
  private readonly pending = new Map<
    string,
    {
      resolve(workbook: SerializedWorkbook): void;
      reject(error: unknown): void;
    }
  >();

  constructor() {
    this.worker?.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
      const item = this.pending.get(event.data.id);
      if (!item) {
        return;
      }
      this.pending.delete(event.data.id);
      if (event.data.error) {
        item.reject(new Error(event.data.error));
        return;
      }
      if (event.data.workbook) {
        item.resolve(event.data.workbook);
      }
    });

    this.destroyRef.onDestroy(() => this.worker?.terminate());
  }

  get isSupported(): boolean {
    return !!this.worker;
  }

  recalculate(workbook: SerializedWorkbook): Promise<SerializedWorkbook> {
    if (!this.worker) {
      return Promise.resolve(workbook);
    }

    const id = crypto.randomUUID();
    const request: WorkerRequest = { id, type: 'recalculate', workbook };
    return new Promise<SerializedWorkbook>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker?.postMessage(request);
    });
  }
}
