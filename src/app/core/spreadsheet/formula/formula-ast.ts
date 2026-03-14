import { CellReference } from '../models/spreadsheet.types';

export type FormulaAstNode =
  | LiteralNode
  | UnaryExpressionNode
  | BinaryExpressionNode
  | CellReferenceNode
  | RangeReferenceNode
  | FunctionCallNode;

export interface BaseAstNode {
  type: string;
}

export interface LiteralNode extends BaseAstNode {
  type: 'Literal';
  valueType: 'number' | 'string' | 'boolean' | 'empty';
  value: number | string | boolean | null;
}

export interface UnaryExpressionNode extends BaseAstNode {
  type: 'UnaryExpression';
  operator: '+' | '-' | '%';
  argument: FormulaAstNode;
}

export interface BinaryExpressionNode extends BaseAstNode {
  type: 'BinaryExpression';
  operator: '+' | '-' | '*' | '/' | '^' | '&' | '=' | '<>' | '<' | '>' | '<=' | '>=';
  left: FormulaAstNode;
  right: FormulaAstNode;
}

export interface CellReferenceNode extends BaseAstNode {
  type: 'CellReference';
  reference: CellReference;
}

export interface RangeReferenceNode extends BaseAstNode {
  type: 'RangeReference';
  start: CellReference;
  end: CellReference;
}

export interface FunctionCallNode extends BaseAstNode {
  type: 'FunctionCall';
  name: string;
  args: FormulaAstNode[];
}

