import { CellReference, RangeReference } from '../models/spreadsheet.types';
import { FormulaAstNode } from './formula-ast';

export interface DependencyExtractionResult {
  references: CellReference[];
  ranges: RangeReference[];
  volatile: boolean;
}

const VOLATILE_FUNCTIONS = new Set(['NOW', 'TODAY']);

export function extractDependencies(ast: FormulaAstNode): DependencyExtractionResult {
  const references = new Map<string, CellReference>();
  const ranges = new Map<string, RangeReference>();
  let volatile = false;

  const visit = (node: FormulaAstNode): void => {
    switch (node.type) {
      case 'CellReference':
        references.set(`${node.reference.sheetId}:${node.reference.row}:${node.reference.col}`, node.reference);
        break;
      case 'RangeReference':
        ranges.set(
          `${node.start.sheetId}:${node.start.row}:${node.start.col}:${node.end.row}:${node.end.col}`,
          {
            sheetId: node.start.sheetId,
            start: node.start,
            end: node.end,
          },
        );
        break;
      case 'FunctionCall':
        if (VOLATILE_FUNCTIONS.has(node.name)) {
          volatile = true;
        }
        node.args.forEach(visit);
        break;
      case 'BinaryExpression':
        visit(node.left);
        visit(node.right);
        break;
      case 'UnaryExpression':
        visit(node.argument);
        break;
      case 'Literal':
        break;
      default: {
        const exhaustive: never = node;
        throw new Error(`Unhandled AST node ${(exhaustive as { type: string }).type}`);
      }
    }
  };

  visit(ast);
  return { references: Array.from(references.values()), ranges: Array.from(ranges.values()), volatile };
}
