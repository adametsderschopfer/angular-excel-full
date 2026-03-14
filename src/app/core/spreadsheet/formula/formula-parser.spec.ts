import { FormulaParser } from './formula-parser';

describe('FormulaParser', () => {
  it('builds AST for nested function formulas', () => {
    const parser = new FormulaParser();
    const ast = parser.parse('=SUM(A1:A5, MAX(B1:B5), 10)', 'sheet-1');

    expect(ast.type).toBe('FunctionCall');
    if (ast.type === 'FunctionCall') {
      expect(ast.name).toBe('SUM');
      expect(ast.args.length).toBe(3);
      expect(ast.args[0].type).toBe('RangeReference');
      expect(ast.args[1].type).toBe('FunctionCall');
      expect(ast.args[2].type).toBe('Literal');
    }
  });
});
