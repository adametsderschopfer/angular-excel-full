import { CellReference, CellValue, EMPTY_VALUE } from '../models/spreadsheet.types';
import { createCellReference } from '../utils/cell-address.util';
import { FormulaAstNode } from './formula-ast';
import { ERROR_DIV_ZERO, ERROR_NAME, ERROR_VALUE, isSpreadsheetError } from './spreadsheet-errors';
import {
  coerceToNumber,
  coerceToString,
  evaluateFunction,
  FunctionContext,
  FunctionRegistry,
  RangeValue,
} from '../functions/function-registry';

export interface EvaluationContext {
  currentSheetId: string;
  currentCell: CellReference;
  functionRegistry: FunctionRegistry;
  now?: Date;
  resolveCell(reference: CellReference): CellValue;
  resolveRange(start: CellReference, end: CellReference): RangeValue;
}

export class FormulaEvaluator {
  evaluate(ast: FormulaAstNode, context: EvaluationContext): CellValue | RangeValue {
    switch (ast.type) {
      case 'Literal':
        return this.evaluateLiteral(ast);
      case 'CellReference':
        return context.resolveCell(ast.reference);
      case 'RangeReference':
        return context.resolveRange(ast.start, ast.end);
      case 'UnaryExpression':
        return this.evaluateUnary(ast.operator, this.evaluate(ast.argument, context));
      case 'BinaryExpression':
        return this.evaluateBinary(ast.operator, this.evaluate(ast.left, context), this.evaluate(ast.right, context));
      case 'FunctionCall': {
        const definition = context.functionRegistry.get(ast.name);
        if (!definition) {
          return ERROR_NAME(`Unknown function "${ast.name}".`);
        }
        const args = ast.args.map((arg) => this.evaluate(arg, context));
        return evaluateFunction(
          definition,
          {
            currentCell: context.currentCell,
            now: context.now ?? new Date(),
          } satisfies FunctionContext,
          args,
        );
      }
    }
  }

  private evaluateLiteral(ast: Extract<FormulaAstNode, { type: 'Literal' }>): CellValue {
    switch (ast.valueType) {
      case 'number':
        return { kind: 'number', value: Number(ast.value) };
      case 'string':
        return { kind: 'string', value: String(ast.value) };
      case 'boolean':
        return { kind: 'boolean', value: Boolean(ast.value) };
      case 'empty':
        return EMPTY_VALUE;
    }
  }

  private evaluateUnary(operator: '+' | '-' | '%', value: CellValue | RangeValue): CellValue {
    if ('kind' in value && value.kind === 'range') {
      return ERROR_VALUE('Unary operators cannot be applied to a range.');
    }
    if (isSpreadsheetError(value)) {
      return value;
    }
    const number = coerceToNumber(value);
    if (typeof number !== 'number') {
      return number;
    }
    switch (operator) {
      case '+':
        return { kind: 'number', value: number };
      case '-':
        return { kind: 'number', value: -number };
      case '%':
        return { kind: 'number', value: number / 100 };
    }
  }

  private evaluateBinary(
    operator: '+' | '-' | '*' | '/' | '^' | '&' | '=' | '<>' | '<' | '>' | '<=' | '>=',
    left: CellValue | RangeValue,
    right: CellValue | RangeValue,
  ): CellValue {
    if ('kind' in left && left.kind === 'range') {
      return ERROR_VALUE('Binary operators do not accept a range on the left-hand side.');
    }
    if ('kind' in right && right.kind === 'range') {
      return ERROR_VALUE('Binary operators do not accept a range on the right-hand side.');
    }
    if (isSpreadsheetError(left)) {
      return left;
    }
    if (isSpreadsheetError(right)) {
      return right;
    }

    if (operator === '&') {
      const lhs = coerceToString(left);
      const rhs = coerceToString(right);
      if (typeof lhs !== 'string') {
        return lhs;
      }
      if (typeof rhs !== 'string') {
        return rhs;
      }
      return { kind: 'string', value: `${lhs}${rhs}` };
    }

    if (['=', '<>', '<', '>', '<=', '>='].includes(operator)) {
      return {
        kind: 'boolean',
        value: compareValues(left, right, operator as '=' | '<>' | '<' | '>' | '<=' | '>='),
      };
    }

    const lhs = coerceToNumber(left);
    const rhs = coerceToNumber(right);

    if (typeof lhs !== 'number') {
      return lhs;
    }
    if (typeof rhs !== 'number') {
      return rhs;
    }

    switch (operator) {
      case '+':
        return { kind: 'number', value: lhs + rhs };
      case '-':
        return { kind: 'number', value: lhs - rhs };
      case '*':
        return { kind: 'number', value: lhs * rhs };
      case '/':
        return rhs === 0 ? ERROR_DIV_ZERO() : { kind: 'number', value: lhs / rhs };
      case '^':
        return { kind: 'number', value: Math.pow(lhs, rhs) };
      default:
        return ERROR_VALUE(`Unsupported operator "${operator}".`);
    }
  }
}

function compareValues(
  left: CellValue,
  right: CellValue,
  operator: '=' | '<>' | '<' | '>' | '<=' | '>=',
): boolean {
  const lhs = comparableValue(left);
  const rhs = comparableValue(right);

  switch (operator) {
    case '=':
      return lhs === rhs;
    case '<>':
      return lhs !== rhs;
    case '<':
      return lhs < rhs;
    case '>':
      return lhs > rhs;
    case '<=':
      return lhs <= rhs;
    case '>=':
      return lhs >= rhs;
  }
}

function comparableValue(value: CellValue): number | string | boolean {
  switch (value.kind) {
    case 'empty':
      return '';
    case 'number':
      return value.value;
    case 'string':
      return value.value;
    case 'boolean':
      return value.value;
    case 'date':
      return value.epochMs;
    case 'array':
      return JSON.stringify(value.values);
    case 'error':
      return value.code;
  }
}

export function createRangeValue(
  currentSheetId: string,
  startRow: number,
  startCol: number,
  endRow: number,
  endCol: number,
  values: CellValue[][],
): RangeValue {
  return {
    kind: 'range',
    values,
    start: createCellReference(currentSheetId, startRow, startCol),
    end: createCellReference(currentSheetId, endRow, endCol),
  };
}
