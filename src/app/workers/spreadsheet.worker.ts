/// <reference lib="webworker" />

import { SpreadsheetEngineImpl } from '../core/spreadsheet/engine/spreadsheet-engine';
import { SerializedWorkbook } from '../core/spreadsheet/models/spreadsheet.types';

interface WorkerRequest {
  id: string;
  type: 'recalculate';
  workbook: SerializedWorkbook;
}

addEventListener('message', ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.type === 'recalculate') {
      const engine = new SpreadsheetEngineImpl(data.workbook);
      engine.recalculate();
      postMessage({ id: data.id, workbook: engine.serialize() });
    }
  } catch (error) {
    postMessage({
      id: data.id,
      error: error instanceof Error ? error.message : 'Worker execution failed.',
    });
  }
});

