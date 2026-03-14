import { CellReference, CellValue } from '../models/spreadsheet.types';
import {
  ERROR_DIV_ZERO,
  ERROR_GENERIC,
  ERROR_NA,
  ERROR_NAME,
  ERROR_VALUE,
  isSpreadsheetError,
} from '../formula/spreadsheet-errors';

export interface RangeValue {
  kind: 'range';
  values: CellValue[][];
  start: CellReference;
  end: CellReference;
}

export interface FunctionContext {
  currentCell: CellReference;
  now: Date;
}

export type FunctionArgument = CellValue | RangeValue;

export interface SpreadsheetFunctionDefinition {
  name: string;
  category:
    | 'math'
    | 'stat'
    | 'logical'
    | 'text'
    | 'lookup'
    | 'date'
    | 'future';
  minArgs: number;
  maxArgs: number;
  volatile?: boolean;
  description: string;
  evaluate(context: FunctionContext, args: FunctionArgument[]): CellValue;
}

const empty = (): CellValue => ({ kind: 'empty' });
const bool = (value: boolean): CellValue => ({ kind: 'boolean', value });
const num = (value: number): CellValue => ({ kind: 'number', value });
const str = (value: string): CellValue => ({ kind: 'string', value });
const date = (value: Date): CellValue => ({ kind: 'date', epochMs: value.getTime() });

function flattenArguments(args: FunctionArgument[]): CellValue[] {
  return args.flatMap((argument) =>
    'kind' in argument && argument.kind === 'range' ? argument.values.flat() : [argument],
  );
}

export function coerceToNumber(value: CellValue): number | ReturnType<typeof ERROR_VALUE> {
  if (isSpreadsheetError(value)) {
    return value;
  }

  switch (value.kind) {
    case 'empty':
      return 0;
    case 'number':
      return value.value;
    case 'boolean':
      return value.value ? 1 : 0;
    case 'date':
      return value.epochMs;
    case 'string': {
      const parsed = Number(value.value);
      return Number.isFinite(parsed) ? parsed : ERROR_VALUE(`Cannot coerce "${value.value}" to number.`);
    }
    case 'array':
      return ERROR_VALUE('Array value cannot be coerced to number.');
  }
}

export function coerceToString(value: CellValue): string | ReturnType<typeof ERROR_VALUE> {
  if (isSpreadsheetError(value)) {
    return value;
  }

  switch (value.kind) {
    case 'empty':
      return '';
    case 'string':
      return value.value;
    case 'number':
      return String(value.value);
    case 'boolean':
      return value.value ? 'TRUE' : 'FALSE';
    case 'date':
      return new Date(value.epochMs).toISOString();
    case 'array':
      return ERROR_VALUE('Array value cannot be coerced to string.');
  }
}

export class FunctionRegistry {
  private readonly functions = new Map<string, SpreadsheetFunctionDefinition>();

  constructor() {
    this.registerBuiltIns();
  }

  get(name: string): SpreadsheetFunctionDefinition | undefined {
    return this.functions.get(name.toUpperCase());
  }

  mustGet(name: string): SpreadsheetFunctionDefinition {
    const fn = this.get(name);
    if (!fn) {
      throw ERROR_NAME(`Unknown function "${name}".`);
    }
    return fn;
  }

  list(): SpreadsheetFunctionDefinition[] {
    return Array.from(this.functions.values());
  }

  register(definition: SpreadsheetFunctionDefinition): void {
    this.functions.set(definition.name.toUpperCase(), {
      ...definition,
      name: definition.name.toUpperCase(),
    });
  }

  private registerBuiltIns(): void {
    const aggregateNumber = (
      name: SpreadsheetFunctionDefinition['name'],
      category: SpreadsheetFunctionDefinition['category'],
      description: string,
      reducer: (numbers: number[]) => number,
      minArgs = 1,
    ) => {
      this.register({
        name,
        category,
        minArgs,
        maxArgs: Number.POSITIVE_INFINITY,
        description,
        evaluate: (_context, args) => {
          const numbers: number[] = [];
          for (const value of flattenArguments(args)) {
            if (value.kind === 'empty') {
              continue;
            }
            const coerced = coerceToNumber(value);
            if (typeof coerced !== 'number') {
              return coerced;
            }
            numbers.push(coerced);
          }
          return num(reducer(numbers));
        },
      });
    };

    aggregateNumber('SUM', 'math', 'Adds values.', (numbers) => numbers.reduce((sum, value) => sum + value, 0));
    aggregateNumber('AVERAGE', 'stat', 'Returns arithmetic mean.', (numbers) =>
      numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : 0,
    );
    aggregateNumber('MIN', 'stat', 'Returns minimum.', (numbers) => (numbers.length ? Math.min(...numbers) : 0));
    aggregateNumber('MAX', 'stat', 'Returns maximum.', (numbers) => (numbers.length ? Math.max(...numbers) : 0));

    this.register({
      name: 'COUNT',
      category: 'stat',
      minArgs: 1,
      maxArgs: Number.POSITIVE_INFINITY,
      description: 'Counts numeric values.',
      evaluate: (_context, args) => {
        const count = flattenArguments(args).filter((value) => value.kind === 'number').length;
        return num(count);
      },
    });

    this.register({
      name: 'COUNTA',
      category: 'stat',
      minArgs: 1,
      maxArgs: Number.POSITIVE_INFINITY,
      description: 'Counts non-empty values.',
      evaluate: (_context, args) => {
        const count = flattenArguments(args).filter((value) => value.kind !== 'empty').length;
        return num(count);
      },
    });

    const unaryFunctions: Array<{ name: string; operation: (value: number) => number }> = [
      { name: 'ABS', operation: Math.abs },
      { name: 'ROUND', operation: (value: number) => Math.round(value) },
      { name: 'SQRT', operation: Math.sqrt },
    ];

    unaryFunctions.forEach(({ name, operation }) => {
      this.register({
        name,
        category: 'math',
        minArgs: 1,
        maxArgs: 1,
        description: `${name} math helper.`,
        evaluate: (_context, args) => {
          const coerced = coerceToNumber(flattenArguments(args)[0] ?? empty());
          if (typeof coerced !== 'number') {
            return coerced;
          }
          return num(operation(coerced));
        },
      });
    });

    this.register({
      name: 'POWER',
      category: 'math',
      minArgs: 2,
      maxArgs: 2,
      description: 'Raises number to power.',
      evaluate: (_context, args) => {
        const [base, exponent] = flattenArguments(args);
        const coercedBase = coerceToNumber(base ?? empty());
        const coercedExponent = coerceToNumber(exponent ?? empty());
        if (typeof coercedBase !== 'number') {
          return coercedBase;
        }
        if (typeof coercedExponent !== 'number') {
          return coercedExponent;
        }
        return num(Math.pow(coercedBase, coercedExponent));
      },
    });

    this.register({
      name: 'MOD',
      category: 'math',
      minArgs: 2,
      maxArgs: 2,
      description: 'Remainder of division.',
      evaluate: (_context, args) => {
        const [left, right] = flattenArguments(args);
        const lhs = coerceToNumber(left ?? empty());
        const rhs = coerceToNumber(right ?? empty());
        if (typeof lhs !== 'number') {
          return lhs;
        }
        if (typeof rhs !== 'number') {
          return rhs;
        }
        if (rhs === 0) {
          return ERROR_DIV_ZERO();
        }
        return num(lhs % rhs);
      },
    });

    this.register({
      name: 'IF',
      category: 'logical',
      minArgs: 2,
      maxArgs: 3,
      description: 'Conditional branching.',
      evaluate: (_context, args) => {
        const [condition, whenTrue, whenFalse] = flattenArguments(args);
        const result = toBoolean(condition ?? empty());
        return result ? (whenTrue ?? empty()) : (whenFalse ?? empty());
      },
    });

    this.register({
      name: 'AND',
      category: 'logical',
      minArgs: 1,
      maxArgs: Number.POSITIVE_INFINITY,
      description: 'Logical AND.',
      evaluate: (_context, args) => bool(flattenArguments(args).every((value) => toBoolean(value))),
    });

    this.register({
      name: 'OR',
      category: 'logical',
      minArgs: 1,
      maxArgs: Number.POSITIVE_INFINITY,
      description: 'Logical OR.',
      evaluate: (_context, args) => bool(flattenArguments(args).some((value) => toBoolean(value))),
    });

    this.register({
      name: 'NOT',
      category: 'logical',
      minArgs: 1,
      maxArgs: 1,
      description: 'Logical negation.',
      evaluate: (_context, args) => bool(!toBoolean(flattenArguments(args)[0] ?? empty())),
    });

    this.register({
      name: 'CONCAT',
      category: 'text',
      minArgs: 1,
      maxArgs: Number.POSITIVE_INFINITY,
      description: 'Concatenates text.',
      evaluate: (_context, args) => {
        let result = '';
        for (const value of flattenArguments(args)) {
          const part = coerceToString(value);
          if (typeof part !== 'string') {
            return part;
          }
          result += part;
        }
        return str(result);
      },
    });

    this.register({
      name: 'LEFT',
      category: 'text',
      minArgs: 1,
      maxArgs: 2,
      description: 'Left substring.',
      evaluate: (_context, args) => {
        const [source, countArg] = flattenArguments(args);
        const sourceText = coerceToString(source ?? empty());
        if (typeof sourceText !== 'string') {
          return sourceText;
        }
        const count = countArg ? coerceToNumber(countArg) : 1;
        if (typeof count !== 'number') {
          return count;
        }
        return str(sourceText.slice(0, count));
      },
    });

    this.register({
      name: 'RIGHT',
      category: 'text',
      minArgs: 1,
      maxArgs: 2,
      description: 'Right substring.',
      evaluate: (_context, args) => {
        const [source, countArg] = flattenArguments(args);
        const sourceText = coerceToString(source ?? empty());
        if (typeof sourceText !== 'string') {
          return sourceText;
        }
        const count = countArg ? coerceToNumber(countArg) : 1;
        if (typeof count !== 'number') {
          return count;
        }
        return str(sourceText.slice(-count));
      },
    });

    this.register({
      name: 'MID',
      category: 'text',
      minArgs: 3,
      maxArgs: 3,
      description: 'Middle substring.',
      evaluate: (_context, args) => {
        const [source, startArg, countArg] = flattenArguments(args);
        const sourceText = coerceToString(source ?? empty());
        const start = coerceToNumber(startArg ?? empty());
        const count = coerceToNumber(countArg ?? empty());
        if (typeof sourceText !== 'string') {
          return sourceText;
        }
        if (typeof start !== 'number') {
          return start;
        }
        if (typeof count !== 'number') {
          return count;
        }
        return str(sourceText.slice(Math.max(0, start - 1), Math.max(0, start - 1) + count));
      },
    });

    this.register({
      name: 'LEN',
      category: 'text',
      minArgs: 1,
      maxArgs: 1,
      description: 'String length.',
      evaluate: (_context, args) => {
        const source = coerceToString(flattenArguments(args)[0] ?? empty());
        return typeof source === 'string' ? num(source.length) : source;
      },
    });

    this.register({
      name: 'TRIM',
      category: 'text',
      minArgs: 1,
      maxArgs: 1,
      description: 'Trim whitespace.',
      evaluate: (_context, args) => {
        const source = coerceToString(flattenArguments(args)[0] ?? empty());
        return typeof source === 'string' ? str(source.trim()) : source;
      },
    });

    this.register({
      name: 'LOWER',
      category: 'text',
      minArgs: 1,
      maxArgs: 1,
      description: 'Lowercase string.',
      evaluate: (_context, args) => {
        const source = coerceToString(flattenArguments(args)[0] ?? empty());
        return typeof source === 'string' ? str(source.toLowerCase()) : source;
      },
    });

    this.register({
      name: 'UPPER',
      category: 'text',
      minArgs: 1,
      maxArgs: 1,
      description: 'Uppercase string.',
      evaluate: (_context, args) => {
        const source = coerceToString(flattenArguments(args)[0] ?? empty());
        return typeof source === 'string' ? str(source.toUpperCase()) : source;
      },
    });

    this.register({
      name: 'ROW',
      category: 'lookup',
      minArgs: 0,
      maxArgs: 1,
      description: 'Current row index.',
      evaluate: (context, args) => {
        const argument = flattenArguments(args)[0];
        if (!argument) {
          return num(context.currentCell.row + 1);
        }
        return num(context.currentCell.row + 1);
      },
    });

    this.register({
      name: 'COLUMN',
      category: 'lookup',
      minArgs: 0,
      maxArgs: 1,
      description: 'Current column index.',
      evaluate: (context) => num(context.currentCell.col + 1),
    });

    this.register({
      name: 'TODAY',
      category: 'date',
      minArgs: 0,
      maxArgs: 0,
      description: 'Current date.',
      volatile: true,
      evaluate: (context) => {
        const next = new Date(context.now);
        next.setHours(0, 0, 0, 0);
        return date(next);
      },
    });

    this.register({
      name: 'NOW',
      category: 'date',
      minArgs: 0,
      maxArgs: 0,
      description: 'Current time.',
      volatile: true,
      evaluate: (context) => date(context.now),
    });

    this.register({
      name: 'DATE',
      category: 'date',
      minArgs: 3,
      maxArgs: 3,
      description: 'Builds date from parts.',
      evaluate: (_context, args) => {
        const [year, month, day] = flattenArguments(args);
        const y = coerceToNumber(year ?? empty());
        const m = coerceToNumber(month ?? empty());
        const d = coerceToNumber(day ?? empty());
        if (typeof y !== 'number') {
          return y;
        }
        if (typeof m !== 'number') {
          return m;
        }
        if (typeof d !== 'number') {
          return d;
        }
        return date(new Date(y, m - 1, d));
      },
    });

    this.register({
      name: 'YEAR',
      category: 'date',
      minArgs: 1,
      maxArgs: 1,
      description: 'Year component.',
      evaluate: (_context, args) => datePart(flattenArguments(args)[0] ?? empty(), 'year'),
    });

    this.register({
      name: 'MONTH',
      category: 'date',
      minArgs: 1,
      maxArgs: 1,
      description: 'Month component.',
      evaluate: (_context, args) => datePart(flattenArguments(args)[0] ?? empty(), 'month'),
    });

    this.register({
      name: 'DAY',
      category: 'date',
      minArgs: 1,
      maxArgs: 1,
      description: 'Day component.',
      evaluate: (_context, args) => datePart(flattenArguments(args)[0] ?? empty(), 'day'),
    });
  }
}

function toBoolean(value: CellValue): boolean {
  if (isSpreadsheetError(value)) {
    return false;
  }
  switch (value.kind) {
    case 'empty':
      return false;
    case 'number':
      return value.value !== 0;
    case 'boolean':
      return value.value;
    case 'string':
      return value.value.length > 0 && value.value.toUpperCase() !== 'FALSE';
    case 'date':
      return true;
    case 'array':
      return value.values.length > 0;
  }
}

function datePart(value: CellValue, part: 'year' | 'month' | 'day'): CellValue {
  if (isSpreadsheetError(value)) {
    return value;
  }
  if (value.kind !== 'date') {
    return ERROR_VALUE('Expected date value.');
  }
  const target = new Date(value.epochMs);
  switch (part) {
    case 'year':
      return num(target.getFullYear());
    case 'month':
      return num(target.getMonth() + 1);
    case 'day':
      return num(target.getDate());
  }
}

export function validateFunctionArgs(
  definition: SpreadsheetFunctionDefinition,
  args: FunctionArgument[],
): CellValue | null {
  if (args.length < definition.minArgs || args.length > definition.maxArgs) {
    return ERROR_NA(
      `${definition.name} expects between ${definition.minArgs} and ${definition.maxArgs} arguments.`,
    );
  }
  return null;
}

export function evaluateFunction(
  definition: SpreadsheetFunctionDefinition,
  context: FunctionContext,
  args: FunctionArgument[],
): CellValue {
  const validationError = validateFunctionArgs(definition, args);
  if (validationError) {
    return validationError;
  }

  try {
    return definition.evaluate(context, args);
  } catch (error) {
    if (error instanceof Error) {
      return ERROR_GENERIC(error.message);
    }
    return ERROR_GENERIC('Function execution failed.');
  }
}
