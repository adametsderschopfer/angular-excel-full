import { describe, expect, it } from 'vitest';
import { buildFunctionSuggestions, applyFunctionSuggestion } from './function-autocomplete.util';
import { FunctionRegistry } from '../../../core/spreadsheet/functions/function-registry';

describe('function-autocomplete.util', () => {
  const registry = new FunctionRegistry();

  it('returns matching suggestions for function prefixes', () => {
    const suggestions = buildFunctionSuggestions('=su', 3, registry.list());
    expect(suggestions.map((suggestion) => suggestion.name)).toContain('SUM');
  });

  it('injects selected function with opening parenthesis', () => {
    const applied = applyFunctionSuggestion('=av', 3, 'AVERAGE');
    expect(applied).toEqual({
      value: '=AVERAGE(',
      cursor: 9,
    });
  });
});
