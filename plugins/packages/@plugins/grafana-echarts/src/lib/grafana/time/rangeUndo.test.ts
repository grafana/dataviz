import { recordRangeChange, undoRangeChange } from './rangeUndo';

describe('rangeUndo', () => {
  it('gives the ranges back in reverse order', () => {
    recordRangeChange({ from: 0, to: 100 }, { from: 10, to: 90 });
    recordRangeChange({ from: 10, to: 90 }, { from: 20, to: 80 });
    expect(undoRangeChange({ from: 20, to: 80 })).toEqual({ from: 10, to: 90 });
    expect(undoRangeChange({ from: 10, to: 90 })).toEqual({ from: 0, to: 100 });
    expect(undoRangeChange({ from: 0, to: 100 })).toBeNull();
  });

  it('empties when something else changed the range', () => {
    recordRangeChange({ from: 0, to: 100 }, { from: 10, to: 90 });
    expect(undoRangeChange({ from: 500, to: 600 })).toBeNull();
    expect(undoRangeChange({ from: 10, to: 90 })).toBeNull();
  });
});
