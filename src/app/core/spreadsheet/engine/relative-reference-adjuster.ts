import { parseCellAddress, formatCellAddress } from '../utils/cell-address.util';
import { FormulaTokenizer } from '../formula/formula-tokenizer';

export class RelativeReferenceAdjuster {
  private readonly tokenizer = new FormulaTokenizer();

  adjustFormula(formula: string, rowDelta: number, colDelta: number): string {
    if (!formula.startsWith('=')) {
      return formula;
    }

    const tokens = this.tokenizer.tokenize(formula);
    const parts: string[] = ['='];

    for (const token of tokens) {
      if (token.type === 'eof') {
        break;
      }

      if (token.type === 'cell-ref') {
        const reference = parseCellAddress(token.value);
        const nextRow = reference.rowAbsolute ? reference.row : reference.row + rowDelta;
        const nextCol = reference.colAbsolute ? reference.col : reference.col + colDelta;
        parts.push(
          formatCellAddress(
            Math.max(0, nextRow),
            Math.max(0, nextCol),
            reference.rowAbsolute,
            reference.colAbsolute,
          ),
        );
        continue;
      }

      if (token.type === 'string') {
        parts.push(`"${token.value.replaceAll('"', '""')}"`);
        continue;
      }

      parts.push(token.value);
    }

    return parts.join('');
  }
}

