import { SpreadsheetFunctionDefinition } from '../../../core/spreadsheet/functions/function-registry';

export interface FunctionSuggestion {
  name: string;
  description: string;
  category: SpreadsheetFunctionDefinition['category'];
  signature: string;
}

export interface FunctionSuggestionContext {
  query: string;
  tokenStart: number;
  tokenEnd: number;
}

export function getFunctionSuggestionContext(
  value: string,
  cursor: number,
): FunctionSuggestionContext | null {
  const prefix = value.slice(0, cursor);
  if (!prefix.startsWith('=')) {
    return null;
  }

  const match = prefix.match(/(?:^|[=(,+\-*/^&<>])\s*([A-Za-z][A-Za-z0-9]*)$/);
  if (!match) {
    return null;
  }

  const query = match[1].toUpperCase();
  const tokenStart = prefix.lastIndexOf(match[1]);
  if (tokenStart < 0) {
    return null;
  }

  return {
    query,
    tokenStart,
    tokenEnd: cursor,
  };
}

export function buildFunctionSuggestions(
  value: string,
  cursor: number,
  functions: SpreadsheetFunctionDefinition[],
  limit = 8,
): FunctionSuggestion[] {
  const context = getFunctionSuggestionContext(value, cursor);
  if (!context) {
    return [];
  }

  return functions
    .filter((definition) => definition.name.startsWith(context.query))
    .sort((left, right) => left.name.localeCompare(right.name))
    .slice(0, limit)
    .map((definition) => ({
      name: definition.name,
      description: definition.description,
      category: definition.category,
      signature: buildSignature(definition),
    }));
}

export function applyFunctionSuggestion(
  value: string,
  cursor: number,
  suggestionName: string,
): { value: string; cursor: number } | null {
  const context = getFunctionSuggestionContext(value, cursor);
  if (!context) {
    return null;
  }

  const nextSuffix = value.slice(context.tokenEnd);
  const insertion = nextSuffix.startsWith('(') ? suggestionName : `${suggestionName}(`;
  const nextValue = `${value.slice(0, context.tokenStart)}${insertion}${nextSuffix}`;
  const nextCursor = context.tokenStart + suggestionName.length + 1;

  return {
    value: nextValue,
    cursor: nextCursor,
  };
}

function buildSignature(definition: SpreadsheetFunctionDefinition): string {
  if (definition.maxArgs === 0) {
    return `${definition.name}()`;
  }

  if (definition.maxArgs === Number.POSITIVE_INFINITY) {
    if (definition.minArgs <= 1) {
      return `${definition.name}(...)`;
    }
    return `${definition.name}(${Array.from({ length: definition.minArgs }, (_, index) => `arg${index + 1}`).join(', ')}, ...)`;
  }

  if (definition.minArgs === definition.maxArgs) {
    return `${definition.name}(${Array.from({ length: definition.maxArgs }, (_, index) => `arg${index + 1}`).join(', ')})`;
  }

  const required = Array.from({ length: definition.minArgs }, (_, index) => `arg${index + 1}`);
  const optional = Array.from(
    { length: definition.maxArgs - definition.minArgs },
    (_, index) => `[arg${definition.minArgs + index + 1}]`,
  );
  return `${definition.name}(${[...required, ...optional].join(', ')})`;
}
