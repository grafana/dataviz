import { toXmlText } from './toImage';

describe('toXmlText', () => {
  it('replaces a lone high surrogate with U+FFFD', () => {
    // The first half of 😀 (U+1F600) without the second half.
    expect(toXmlText('cpu \uD83D')).toBe('cpu \uFFFD');
  });

  it('replaces a lone low surrogate with U+FFFD', () => {
    expect(toXmlText('\uDE00 cpu')).toBe('\uFFFD cpu');
  });

  it('keeps a complete surrogate pair', () => {
    expect(toXmlText('cpu 😀')).toBe('cpu 😀');
  });

  it('removes the control characters that XML does not allow', () => {
    expect(toXmlText('a\u0000b\u001fc\td')).toBe('abc\td');
  });

  it('gives text that encodeURIComponent accepts', () => {
    expect(() => encodeURIComponent(toXmlText('series \uD83D, \uDE00'))).not.toThrow();
  });
});
