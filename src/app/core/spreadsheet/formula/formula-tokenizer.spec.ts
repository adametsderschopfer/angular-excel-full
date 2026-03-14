import { FormulaTokenizer } from './formula-tokenizer';

describe('FormulaTokenizer', () => {
  it('tokenizes numbers, cell refs and functions', () => {
    const tokenizer = new FormulaTokenizer();
    const tokens = tokenizer.tokenize('=SUM($A$1:B2, 12, "hi")');

    expect(tokens.map((token) => `${token.type}:${token.value}`)).toEqual([
      'identifier:SUM',
      'lparen:(',
      'cell-ref:$A$1',
      'colon::',
      'cell-ref:B2',
      'comma:,',
      'number:12',
      'comma:,',
      'string:hi',
      'rparen:)',
      'eof:',
    ]);
  });
});

