import { SerializedWorkbook } from '../models/spreadsheet.types';

const DB_NAME = 'spreadsheet-studio';
const STORE_NAME = 'workbooks';
const DB_VERSION = 1;

export class IndexedDbWorkbookRepository {
  async save(workbook: SerializedWorkbook): Promise<void> {
    if (typeof indexedDB === 'undefined') {
      return;
    }
    const db = await this.open();
    await requestToPromise(db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put(workbook, workbook.id));
  }

  async load(workbookId: string): Promise<SerializedWorkbook | null> {
    if (typeof indexedDB === 'undefined') {
      return null;
    }
    const db = await this.open();
    const result = await requestToPromise<SerializedWorkbook | undefined>(
      db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(workbookId),
    );
    return result ?? null;
  }

  async list(): Promise<SerializedWorkbook[]> {
    if (typeof indexedDB === 'undefined') {
      return [];
    }
    const db = await this.open();
    return requestToPromise<SerializedWorkbook[]>(
      db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll(),
    );
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
    });
  }
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}
