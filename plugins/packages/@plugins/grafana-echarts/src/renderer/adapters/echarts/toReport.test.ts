import { removeHidden, reportNumber, reportText } from './toReport';

describe('reportNumber', () => {
  it('gives 4 significant digits at most, as JSON.stringify writes the number (tool.56)', () => {
    const cases: Array<[number, string]> = [
      [12345, '12350'],
      [1.2345, '1.235'],
      [-0.00012345, '-0.0001235'],
      [1.5e21, '1.5e+21'],
      [-1.2345e-7, '-1.235e-7'],
      [0.000001, '0.000001'],
      [9.9996, '10'],
      [99995, '100000'],
      [-0, '0'],
      [20, '20'],
    ];
    for (const [value, text] of cases) {
      expect(reportNumber(value)).toBe(text);
    }
  });
});

describe('reportText', () => {
  it('removes the characters that do not show, keeps a joiner between two characters, and writes JSON', () => {
    expect(reportText('a\nb​c‮d')).toBe('"abcd"');
    expect(reportText('‍x‍‍y‍')).toBe('"xy"');
    expect(reportText('👨‍👩')).toBe('"👨‍👩"');
    expect(reportText('"<b>"')).toBe('"\\"<b>\\""');
  });

  it('cuts a value to maxMessageValueChars, with … as the last character', () => {
    expect(reportText('x'.repeat(120))).toBe(`"${'x'.repeat(99)}…"`);
  });

  it('removes a variation selector and a blank letter', () => {
    expect(removeHidden('a️bㅤc')).toBe('abc');
  });
});
