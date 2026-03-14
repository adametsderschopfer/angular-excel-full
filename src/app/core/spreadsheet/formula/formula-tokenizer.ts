export type FormulaTokenType =
  | 'number'
  | 'string'
  | 'boolean'
  | 'identifier'
  | 'cell-ref'
  | 'operator'
  | 'comma'
  | 'lparen'
  | 'rparen'
  | 'colon'
  | 'eof';

export interface FormulaToken {
  type: FormulaTokenType;
  value: string;
  start: number;
  end: number;
}

const NUMBER_PATTERN = /^(?:\d+(?:\.\d+)?|\.\d+)/;
const IDENTIFIER_PATTERN = /^[A-Za-z_][A-Za-z0-9_.]*/;
const CELL_REF_PATTERN = /^\$?[A-Za-z]{1,3}\$?\d+/;

export class FormulaTokenizer {
  tokenize(input: string): FormulaToken[] {
    const source = input.startsWith('=') ? input.slice(1) : input;
    const tokens: FormulaToken[] = [];
    let index = 0;

    while (index < source.length) {
      const char = source[index];

      if (/\s/.test(char)) {
        index += 1;
        continue;
      }

      if (char === '"') {
        const start = index;
        index += 1;
        let value = '';

        while (index < source.length) {
          if (source[index] === '"' && source[index + 1] === '"') {
            value += '"';
            index += 2;
            continue;
          }

          if (source[index] === '"') {
            index += 1;
            break;
          }

          value += source[index];
          index += 1;
        }

        tokens.push({ type: 'string', value, start, end: index });
        continue;
      }

      const slice = source.slice(index);
      const cellMatch = CELL_REF_PATTERN.exec(slice);
      if (cellMatch) {
        const value = cellMatch[0];
        tokens.push({ type: 'cell-ref', value, start: index, end: index + value.length });
        index += value.length;
        continue;
      }

      const numberMatch = NUMBER_PATTERN.exec(slice);
      if (numberMatch) {
        const value = numberMatch[0];
        tokens.push({ type: 'number', value, start: index, end: index + value.length });
        index += value.length;
        continue;
      }

      const identifierMatch = IDENTIFIER_PATTERN.exec(slice);
      if (identifierMatch) {
        const value = identifierMatch[0];
        const upperValue = value.toUpperCase();
        const type = upperValue === 'TRUE' || upperValue === 'FALSE' ? 'boolean' : 'identifier';
        tokens.push({ type, value: upperValue, start: index, end: index + value.length });
        index += value.length;
        continue;
      }

      const twoCharOperator = source.slice(index, index + 2);
      if (['<=', '>=', '<>'].includes(twoCharOperator)) {
        tokens.push({ type: 'operator', value: twoCharOperator, start: index, end: index + 2 });
        index += 2;
        continue;
      }

      switch (char) {
        case '+':
        case '-':
        case '*':
        case '/':
        case '^':
        case '&':
        case '=':
        case '<':
        case '>':
        case '%':
          tokens.push({ type: 'operator', value: char, start: index, end: index + 1 });
          index += 1;
          break;
        case ',':
          tokens.push({ type: 'comma', value: char, start: index, end: index + 1 });
          index += 1;
          break;
        case '(':
          tokens.push({ type: 'lparen', value: char, start: index, end: index + 1 });
          index += 1;
          break;
        case ')':
          tokens.push({ type: 'rparen', value: char, start: index, end: index + 1 });
          index += 1;
          break;
        case ':':
          tokens.push({ type: 'colon', value: char, start: index, end: index + 1 });
          index += 1;
          break;
        default:
          throw new Error(`Unexpected token "${char}" at position ${index + 1}.`);
      }
    }

    tokens.push({ type: 'eof', value: '', start: source.length, end: source.length });
    return tokens;
  }
}

