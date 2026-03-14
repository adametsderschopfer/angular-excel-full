import { SpreadsheetErrorCode, SpreadsheetErrorValue } from '../models/spreadsheet.types';

export function spreadsheetError(code: SpreadsheetErrorCode, message: string): SpreadsheetErrorValue {
  return { kind: 'error', code, message };
}

export function isSpreadsheetError(value: unknown): value is SpreadsheetErrorValue {
  return !!value && typeof value === 'object' && (value as SpreadsheetErrorValue).kind === 'error';
}

export const ERROR_DIV_ZERO = () => spreadsheetError('#DIV/0!', 'Division by zero.');
export const ERROR_VALUE = (message = 'Invalid value.') => spreadsheetError('#VALUE!', message);
export const ERROR_REF = (message = 'Invalid reference.') => spreadsheetError('#REF!', message);
export const ERROR_NAME = (message = 'Unknown function or identifier.') =>
  spreadsheetError('#NAME?', message);
export const ERROR_NA = (message = 'Value not available.') => spreadsheetError('#N/A', message);
export const ERROR_CIRCULAR = (message = 'Circular dependency detected.') =>
  spreadsheetError('#CIRCULAR!', message);
export const ERROR_GENERIC = (message = 'Formula error.') => spreadsheetError('#ERROR!', message);

