import { SpreadsheetEngineImpl } from './spreadsheet-engine';

describe('SpreadsheetEngineImpl', () => {
  it('recalculates dependent cells incrementally', () => {
    const engine = new SpreadsheetEngineImpl();
    const sheetId = engine.getWorkbookSnapshot().activeSheetId;

    engine.setCellInput(sheetId, 'A1', '10');
    engine.setCellInput(sheetId, 'A2', '=A1+5');
    engine.setCellInput(sheetId, 'A3', '=A2*2');

    expect(engine.getCell(sheetId, 'A3').display).toBe('30');

    engine.setCellInput(sheetId, 'A1', '20');
    expect(engine.getCell(sheetId, 'A2').display).toBe('25');
    expect(engine.getCell(sheetId, 'A3').display).toBe('50');
  });

  it('detects circular references', () => {
    const engine = new SpreadsheetEngineImpl();
    const sheetId = engine.getWorkbookSnapshot().activeSheetId;

    engine.setCellInput(sheetId, 'B1', '=B2');
    engine.setCellInput(sheetId, 'B2', '=B1');

    expect(engine.getCell(sheetId, 'B1').display).toBe('#CIRCULAR!');
    expect(engine.getCell(sheetId, 'B2').display).toBe('#CIRCULAR!');
  });

  it('fills formulas with shifted relative references', () => {
    const engine = new SpreadsheetEngineImpl();
    const sheetId = engine.getWorkbookSnapshot().activeSheetId;

    engine.setCellInput(sheetId, 'A1', '2');
    engine.setCellInput(sheetId, 'A2', '3');
    engine.setCellInput(sheetId, 'B1', '=A1');
    engine.fillDown(sheetId, 'B1', 'B2');

    expect(engine.getCell(sheetId, 'B2').rawInput).toBe('=A2');
    expect(engine.getCell(sheetId, 'B2').display).toBe('3');
  });

  it('recalculates formulas that depend on full ranges', () => {
    const engine = new SpreadsheetEngineImpl();
    const sheetId = engine.getWorkbookSummary().activeSheetId;

    engine.setCellInput(sheetId, 'C1', '1');
    engine.setCellInput(sheetId, 'C2', '2');
    engine.setCellInput(sheetId, 'C3', '3');
    engine.setCellInput(sheetId, 'D1', '=SUM(C1:C3)');
    expect(engine.getCell(sheetId, 'D1').display).toBe('6');

    engine.setCellInput(sheetId, 'C2', '10');
    expect(engine.getCell(sheetId, 'D1').display).toBe('14');
  });

  it('clears formats without removing cell values', () => {
    const engine = new SpreadsheetEngineImpl();
    const sheetId = engine.getWorkbookSummary().activeSheetId;

    engine.setCellInput(sheetId, 'A1', 'Styled');
    engine.applyStyleToRange(sheetId, 'A1', 'A1', {
      fontWeight: 'bold',
      backgroundColor: '#fff2cc',
      border: { bottom: '1px solid #b7b7b7' },
      wrapText: true,
    });

    engine.clearRangeStyles(sheetId, 'A1', 'A1');

    expect(engine.getCell(sheetId, 'A1').rawInput).toBe('Styled');
    expect(engine.getCell(sheetId, 'A1').style.fontWeight).toBeUndefined();
    expect(engine.getCell(sheetId, 'A1').style.border).toBeUndefined();
    expect(engine.getCell(sheetId, 'A1').style.wrapText).toBeUndefined();
  });
});
