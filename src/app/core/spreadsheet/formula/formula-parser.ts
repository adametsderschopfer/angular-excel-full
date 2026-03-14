import { createCellReference, parseCellAddress } from '../utils/cell-address.util';
import { WorksheetId } from '../models/spreadsheet.types';
import {
  BinaryExpressionNode,
  CellReferenceNode,
  FormulaAstNode,
  FunctionCallNode,
  LiteralNode,
  RangeReferenceNode,
  UnaryExpressionNode,
} from './formula-ast';
import { FormulaToken, FormulaTokenizer } from './formula-tokenizer';
import { ERROR_GENERIC } from './spreadsheet-errors';

const PRECEDENCE: Record<string, number> = {
  ':': 70,
  '^': 60,
  '%': 55,
  '*': 50,
  '/': 50,
  '+': 40,
  '-': 40,
  '&': 35,
  '=': 30,
  '<>': 30,
  '<': 30,
  '>': 30,
  '<=': 30,
  '>=': 30,
};

export class FormulaParser {
  private readonly tokenizer = new FormulaTokenizer();

  parse(formula: string, sheetId: WorksheetId): FormulaAstNode {
    const tokens = this.tokenizer.tokenize(formula);
    let index = 0;

    const peek = () => tokens[index];
    const consume = () => tokens[index++];
    const expect = (type: FormulaToken['type']) => {
      const token = consume();
      if (token.type !== type) {
        throw ERROR_GENERIC(`Expected ${type} but found "${token.value || token.type}".`);
      }
      return token;
    };

    const parseExpression = (minimumPrecedence = 0): FormulaAstNode => {
      let left = parsePrefix();

      while (true) {
        const token = peek();
        const precedence = token.type === 'operator' || token.type === 'colon' ? PRECEDENCE[token.value] : undefined;
        if (precedence === undefined || precedence < minimumPrecedence) {
          break;
        }

        consume();

        if (token.value === '%') {
          left = {
            type: 'UnaryExpression',
            operator: '%',
            argument: left,
          } satisfies UnaryExpressionNode;
          continue;
        }

        const right = parseExpression(token.value === '^' ? precedence : precedence + 1);
        if (token.value === ':') {
          if (left.type !== 'CellReference' || right.type !== 'CellReference') {
            throw ERROR_GENERIC('Range operator requires cell references on both sides.');
          }

          left = {
            type: 'RangeReference',
            start: left.reference,
            end: right.reference,
          } satisfies RangeReferenceNode;
          continue;
        }

        left = {
          type: 'BinaryExpression',
          operator: token.value as BinaryExpressionNode['operator'],
          left,
          right,
        } satisfies BinaryExpressionNode;
      }

      return left;
    };

    const parsePrefix = (): FormulaAstNode => {
      const token = consume();

      switch (token.type) {
        case 'number':
          return {
            type: 'Literal',
            valueType: 'number',
            value: Number(token.value),
          } satisfies LiteralNode;
        case 'string':
          return {
            type: 'Literal',
            valueType: 'string',
            value: token.value,
          } satisfies LiteralNode;
        case 'boolean':
          return {
            type: 'Literal',
            valueType: 'boolean',
            value: token.value === 'TRUE',
          } satisfies LiteralNode;
        case 'cell-ref': {
          const reference = parseCellAddress(token.value);
          return {
            type: 'CellReference',
            reference: createCellReference(
              sheetId,
              reference.row,
              reference.col,
              reference.rowAbsolute,
              reference.colAbsolute,
            ),
          } satisfies CellReferenceNode;
        }
        case 'identifier':
          if (peek().type === 'lparen') {
            consume();
            const args: FormulaAstNode[] = [];
            if (peek().type !== 'rparen') {
              while (true) {
                args.push(parseExpression());
                if (peek().type !== 'comma') {
                  break;
                }
                consume();
              }
            }
            expect('rparen');
            return {
              type: 'FunctionCall',
              name: token.value,
              args,
            } satisfies FunctionCallNode;
          }
          throw ERROR_GENERIC(`Unexpected identifier "${token.value}".`);
        case 'operator':
          if (token.value === '+' || token.value === '-') {
            return {
              type: 'UnaryExpression',
              operator: token.value,
              argument: parseExpression(56),
            } satisfies UnaryExpressionNode;
          }
          throw ERROR_GENERIC(`Unexpected operator "${token.value}".`);
        case 'lparen': {
          const expression = parseExpression();
          expect('rparen');
          return expression;
        }
        default:
          throw ERROR_GENERIC(`Unexpected token "${token.value || token.type}".`);
      }
    };

    const ast = parseExpression();
    if (peek().type !== 'eof') {
      throw ERROR_GENERIC(`Unexpected trailing token "${peek().value}".`);
    }
    return ast;
  }
}

