import { RelativeReferenceAdjuster } from './relative-reference-adjuster';

describe('RelativeReferenceAdjuster', () => {
  it('shifts relative references during fill', () => {
    const adjuster = new RelativeReferenceAdjuster();
    expect(adjuster.adjustFormula('=A1+$B$1+C$2+$D3', 1, 2)).toBe('=C2+$B$1+E$2+$D4');
  });
});

