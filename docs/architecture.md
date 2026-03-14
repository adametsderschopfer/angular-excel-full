# A. Architecture Overview

`Spreadsheet Studio` разделён на два независимых слоя.

- `core/spreadsheet`: pure TypeScript engine без Angular-зависимостей. Здесь лежат document model, sparse storage, parser/tokenizer/AST, evaluator, dependency graph, recalc pipeline, import/export adapters и сериализация.
- `features/spreadsheet`: Angular standalone UI shell, formula bar, virtualized grid, selection/editing state, history, worker bridge и autosave.

Ключевые решения:

- `standalone components` вместо `NgModules`: меньше ceremony, проще feature composition, лучше соответствует Angular 20+ best practices.
- `signals` для UI state: fine-grained reactivity без глобального store boilerplate.
- `pure engine`: ядро можно запускать и на main thread, и в Web Worker без адаптации бизнес-логики.
- `sparse storage`: `Map<PackedCellKey, CellRecord>` вместо dense matrix, чтобы не расходовать память на пустые миллионы ячеек.
- `hybrid rendering`: данные рендерятся DOM-элементами только для видимого viewport, а editor живёт overlay-слоем поверх grid.

# B. Angular Project Structure

```text
src/
  app/
    core/
      spreadsheet/
        engine/
        formula/
        functions/
        graph/
        io/
        models/
        storage/
        utils/
    features/
      spreadsheet/
        components/
        services/
        state/
    workers/
  styles.scss
docs/
  architecture.md
```

Распределение ответственности:

- `engine/`: публичный API spreadsheet engine, ref shifting, orchestration.
- `formula/`: tokenizer, parser, AST, evaluator, errors, dependency extraction.
- `functions/`: extensible registry с metadata и runtime contract.
- `graph/`: directed dependency graph и topological recomputation.
- `io/`: CSV/XLSX/IndexedDB adapters.
- `features/.../services`: Angular facade, viewport, worker bridge, history.
- `features/.../state`: UI-specific selection model.

# C. Core Data Model

`Workbook -> WorksheetData -> Map<PackedCellKey, CellRecord>`.

Выбранная модель:

- `Workbook`: sheets, activeSheetId, metadata, named ranges, style table.
- `WorksheetData`: размеры листа, sparse map ячеек, row/col meta, merges, filters, frozen panes.
- `CellRecord`: `rawInput`, `formula`, `ast`, `value`, `display`, `references`, `volatile`, `parseError`, `styleId`.
- `CellValue`: explicit tagged union (`empty`, `string`, `number`, `boolean`, `date`, `array`, `error`).

Почему так:

- `rawInput` нужен для formula bar, undo/redo и export.
- `ast` кешируется рядом с ячейкой, чтобы не парсить формулу повторно на каждый recalc.
- `display` отделён от `value`, чтобы formatting и computation не смешивались.
- `styleTable` должен стать deduplicated table для range styling; сейчас foundation уже готов под style id.

# D. Formula Grammar

Поддерживаемая грамматика текущего engine:

- literals: numbers, strings, booleans
- unary: `+`, `-`, postfix `%`
- binary: `+ - * / ^ & = <> < > <= >=`
- grouping: `( ... )`
- references: `A1`, `$A$1`, `A$1`, `$A1`
- ranges: `A1:B8`
- functions: `SUM(...)`, `IF(...)`, `MAX(...)`

Парсер построен как Pratt parser. Для spreadsheet grammar это лучше recursive descent в двух местах:

- проще добавлять новые infix/postfix operators;
- легче держать precedence таблицу в одном месте;
- меньше кода для бинарных и range-выражений.

# E. Tokenizer Implementation

Tokenizer:

- отрезает ведущий `=`;
- пропускает whitespace;
- выделяет `number`, `string`, `boolean`, `identifier`, `cell-ref`, `operator`, `comma`, `lparen`, `rparen`, `colon`, `eof`.

Trade-off:

- cell refs распознаются ещё на lexical этапе. Это ускоряет parser и снижает ambiguity вокруг `A1` vs identifier.
- cross-sheet refs (`Sheet1!A1`) пока не включены в код, но grammar и AST можно расширить отдельным token типом без пересборки остального evaluator.

# F. Parser Implementation

`FormulaParser`:

- управляется через precedence map;
- `parsePrefix()` строит literals, unary expressions, cell refs, function calls, grouped expressions;
- `parseExpression(minPrecedence)` обрабатывает infix и postfix ops;
- `:` превращает две cell refs в `RangeReferenceNode`.

Parse-time ошибки формируются отдельно от eval-time:

- invalid token / unexpected suffix -> `#ERROR!`
- invalid reference syntax -> `#REF!`
- unknown identifier outside function call -> `#ERROR!`

# G. AST Model

AST узлы:

- `Literal`
- `UnaryExpression`
- `BinaryExpression`
- `CellReference`
- `RangeReference`
- `FunctionCall`

Почему AST хранится в ячейке:

- это избавляет от re-tokenize/re-parse на каждом recalculation pass;
- dependency extraction и evaluator читают одну и ту же структуру;
- ref shifting можно в будущем делать AST-aware serializer-ом, а не только token-aware adjuster-ом.

# H. Evaluation Engine

`FormulaEvaluator` получает:

- AST
- `resolveCell`
- `resolveRange`
- `FunctionRegistry`
- `currentCell`

Coercion rules в текущем foundation:

- `empty -> 0` в numeric context
- `boolean -> 1/0`
- `date -> epochMs`
- `string -> number` через `Number()`, иначе `#VALUE!`
- range не допускается в обычных binary ops, кроме function args

Error propagation:

- если operand уже error, он поднимается вверх;
- `1/0 -> #DIV/0!`
- invalid coercion -> `#VALUE!`
- unknown function -> `#NAME?`

# I. Dependency Graph

`DependencyGraph` хранит две карты:

- `precedents: node -> Set<dependency>`
- `dependents: dependency -> Set<reverse edges>`

Node key формат: `sheetId:row:col`.

Это даёт:

- быстрый reverse lookup для invalidation;
- локальный recalc только affected closure;
- независимость от UI и Angular runtime.

Текущий code path раскладывает range dependencies в cell-level edges на этапе graph update. Для SaaS-масштаба это нужно эволюционировать в mixed model:

- small ranges: expand to cells
- large aggregate ranges: store as range node + segment tree / aggregator cache

# J. Recalculation Algorithm

Алгоритм:

1. После изменения ячейки обновляется AST и dependencies.
2. Graph строит `affected = changedCell + all dependents`.
3. На affected subgraph выполняется topological sort.
4. Ячейки из `order` пересчитываются по порядку.
5. Узлы, которые не попали в order, маркируются как cycle.

Выбор стратегии:

- в foundation используется eager incremental recalc на изменение ячейки;
- это даёт лучший UX для spreadsheet;
- для тяжёлых batch-операций следующий шаг: `transaction + debounce + worker offload`.

# K. Excel Functions Registry

`FunctionRegistry` уже поддерживает categories и metadata. Минимальный набор:

- math: `SUM`, `ABS`, `ROUND`, `POWER`, `SQRT`, `MOD`
- stat: `AVERAGE`, `COUNT`, `COUNTA`, `MIN`, `MAX`
- logical: `IF`, `AND`, `OR`, `NOT`
- text: `CONCAT`, `LEFT`, `RIGHT`, `MID`, `LEN`, `TRIM`, `LOWER`, `UPPER`
- lookup/reference: `ROW`, `COLUMN`
- date: `TODAY`, `NOW`, `DATE`, `YEAR`, `MONTH`, `DAY`

Путь к 200+ функциям:

- разбить registry на packs (`math-pack`, `text-pack`, `lookup-pack`, `date-pack`, `financial-pack`);
- у каждой функции хранить `name`, `category`, `description`, `arg metadata`, `volatility`, `determinism`;
- добавить lazy loading packs и help/autocomplete metadata;
- тестировать pack-by-pack + shared coercion contract suite.

# L. Reference Shifting Logic

`RelativeReferenceAdjuster` работает token-level трансформацией:

- relative row/col смещаются;
- absolute axes сохраняются;
- string literals остаются без изменений.

Пример:

- source: `=A1+$B$1+C$2+$D3`
- fill by `(row+1, col+2)` -> `=C2+$B$1+E$2+$D4`

Следующий шаг для structural edits (`insertRow`, `deleteColumn`): нужен отдельный `reference rewriter`, который понимает не только relative move, но и worksheet structural operations.

# M. Storage and Persistence

Выбранный storage path:

- `Map<PackedCellKey, CellRecord>` для hot in-memory access
- `IndexedDB` для persisted workbook snapshots
- `localStorage` можно оставить для UI metadata, но не для больших workbooks

Почему packed key:

- memory footprint ниже, чем nested `Map<row, Map<col, cell>>`
- lookup по visible viewport дешёвый
- сериализация простая

Минусы:

- range scans требуют вычислять ключи вручную;
- row-wise iteration не так удобна, как nested row map.

Для browser Angular app это всё равно лучший default. Если нужно ещё быстрее выполнять row ops и filters, можно добавить secondary row index.

# N. Virtual Grid Rendering Strategy

Текущий renderer:

- DOM-only, но virtualized по rows и columns;
- рисует только видимый viewport + overscan;
- позиционирует cells абсолютно;
- sticky row/column headers;
- editor живёт как overlay input над active cell.

Почему не canvas в baseline:

- DOM проще для accessibility, focus, clipboard, IME input и editor behavior;
- canvas имеет смысл как future display renderer при сотнях тысяч hot cells на экране, но editing и selection overlay всё равно останутся DOM-layer.

Рекомендуемая эволюция:

- hybrid renderer: canvas display + DOM editor/selection
- frozen panes как отдельные synchronized surfaces

# O. Angular UI Architecture

UI слой:

- `SpreadsheetWorkspaceComponent`: shell, sheet tabs, import/export actions
- `FormulaBarComponent`: raw input текущей ячейки
- `SpreadsheetGridComponent`: viewport, selection, keyboard, clipboard
- `SpreadsheetFacade`: orchestration между Angular и pure engine
- `SelectionModel`, `GridViewportService`, `UndoRedoService`

State split:

- workbook/engine snapshot
- selection state
- editing state
- viewport state
- history state

Это лучше, чем огромный global NgRx store: у spreadsheet UI много hot local state и высокая частота обновлений по viewport/editing.

# P. Worker Architecture

`spreadsheet.worker.ts` уже умеет:

- принимать serialized workbook
- запускать `SpreadsheetEngineImpl` внутри worker
- выполнять `recalculate()`
- возвращать новый snapshot

Recommended next protocol:

- `loadWorkbook`
- `applyOps[]`
- `cancelJob`
- `recalculateDirty`
- `getAffectedCells`

Main thread отвечает за:

- pointer/keyboard UX
- viewport/rendering
- optimistic edit buffering

Worker отвечает за:

- parse/eval/recalc
- future heavy import/export transforms
- formula guardrails/timeouts

# Q. Undo/Redo System

Сейчас реализован snapshot-based history command model:

- `undo()` и `redo()` хранят сериализованные workbook snapshots до/после действия;
- команды записываются на edit, paste, fill.

Для production scale дальше нужно перейти на patch-based history:

- `CellInputPatch`
- `RangePastePatch`
- `RowInsertPatch`
- `FormatPatch`
- grouped transaction boundaries

Но для working foundation snapshot history даёт простую и надёжную семантику.

# R. Import/Export

Сейчас:

- CSV import/export через отдельный adapter
- XLSX import/export через `xlsx`, полностью изолированный от core engine

Важно:

- core engine не знает о библиотеке XLSX;
- mapping между workbook model и third-party format живёт в adapter layer.

Следующий шаг:

- styles/formulas/merges richer XLSX mapping
- delimiter detection
- encoding heuristics
- formula injection safeguards on export

# S. Testing Strategy

Уже покрыты unit tests:

- address conversion
- tokenizer
- parser
- dependency graph
- relative reference shifting
- incremental recalc / circular refs / fill-down

Дальнейшая стратегия:

- property-based tests: address roundtrip, parser/evaluator invariants
- integration tests: clipboard flows, import/export loops, history transactions
- UI tests: selection, keyboard navigation, editor lifecycle, virtualization boundaries
- perf tests: large sheet smoke benchmarks in worker and main thread

# T. Performance Optimizations

Текущие и планируемые оптимизации:

- sparse matrix instead of dense arrays
- packed numeric coordinates
- AST caching per formula cell
- reverse dependency graph
- incremental recalc instead of full-sheet scan
- viewport virtualization by rows and columns
- batched autosave through debounce
- worker offload boundary already in place

Следующие high-impact шаги:

- compile AST to bytecode / callable closures
- range aggregation caches
- dirty flags per sheet segment
- secondary indexes for rows/filters
- style table deduplication with immutable style ids

# U. Scale-Up Plan to Google Sheets Level

Чтобы вырасти до уровня Google Sheets / Excel Online, нужны отдельные подсистемы:

- named ranges and named expressions
- array formulas, dynamic arrays, spill ranges
- lookup pack: `XLOOKUP`, `INDEX/MATCH`, `SUMIF/SUMIFS`, `COUNTIF/COUNTIFS`
- structured references / tables
- comments / protected ranges / permissions
- charting and pivot layer
- collaborative editing
- server-backed persistence and compute sharding

С точки зрения engine:

- range dependency compression
- formula compilation caches
- per-sheet recalc shards
- volatility scheduling
- memoized lookup indexes

# V. Real TypeScript Code for Critical Modules

Ключевые модули уже лежат в коде проекта:

- `src/app/core/spreadsheet/utils/cell-address.util.ts`
- `src/app/core/spreadsheet/formula/formula-tokenizer.ts`
- `src/app/core/spreadsheet/formula/formula-parser.ts`
- `src/app/core/spreadsheet/formula/formula-ast.ts`
- `src/app/core/spreadsheet/formula/spreadsheet-errors.ts`
- `src/app/core/spreadsheet/functions/function-registry.ts`
- `src/app/core/spreadsheet/formula/formula-evaluator.ts`
- `src/app/core/spreadsheet/graph/dependency-graph.ts`
- `src/app/core/spreadsheet/engine/spreadsheet-engine.ts`
- `src/app/core/spreadsheet/engine/relative-reference-adjuster.ts`
- `src/app/core/spreadsheet/storage/worksheet-store.ts`
- `src/app/features/spreadsheet/state/selection-model.ts`
- `src/app/features/spreadsheet/services/undo-redo.service.ts`
- `src/app/features/spreadsheet/services/grid-viewport.service.ts`
- `src/app/features/spreadsheet/components/spreadsheet-grid.component.ts`
- `src/app/features/spreadsheet/components/formula-bar.component.ts`
- `src/app/features/spreadsheet/services/spreadsheet-worker.service.ts`

# W. Development Roadmap by Milestones

1. Foundation
   Pure engine, sparse storage, formulas, recalc graph, virtualized grid, formula bar, clipboard, history, CSV/XLSX, IndexedDB.
2. Structural Editing
   Insert/delete row/column, resize, hide/show, merges, frozen panes, richer styles, better formatter layer.
3. Data Tools
   Sort/filter architecture, named ranges, multi-sheet formulas, lookup functions, validation.
4. Scale and Performance
   Worker-first recalculation, range aggregation nodes, compiled formulas, perf benchmarks, large workbook tests.
5. Collaboration
   Server persistence, diff sync, OT/CRDT, presence, permissions, conflict resolution.
6. Enterprise Spreadsheet
   charts, pivots, tables, comments, protected ranges, audit log, plugin/function packs.
