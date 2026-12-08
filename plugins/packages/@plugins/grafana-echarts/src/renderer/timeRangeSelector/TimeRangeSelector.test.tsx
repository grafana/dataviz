import { rangeUtil } from '@grafana/data';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { TimeRangeSelector } from '@grafana/ui/unstable';

const value = rangeUtil.convertRawToRange({ from: '2026-11-01 10:00:00', to: '2026-11-02 11:00:00' }, 'utc');

function setup() {
  const onChange = jest.fn();
  render(
    <TimeRangeSelector
      compactDesign="tabs"
      hideTimeZone
      hideFiscalYear
      onChangeTimeZone={() => {}}
      value={value}
      timeZone="utc"
      onChange={onChange}
    />
  );
  return { user: userEvent.setup(), onChange };
}

afterEach(() => localStorage.clear());

it('supplies quick ranges and applies custom durations', async () => {
  const { user, onChange } = setup();
  expect(screen.getByText('Last 5 minutes')).toBeVisible();
  await user.type(screen.getByRole('textbox', { name: 'Search quick ranges' }), '3h{Enter}');
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ raw: { from: 'now-3h', to: 'now' } }));
});

it('edits absolute inputs without applying until requested', async () => {
  const { user, onChange } = setup();
  await user.click(screen.getByRole('tab', { name: 'Absolute' }));
  await user.click(screen.getAllByRole('button', { name: 'Open calendar' })[0]);
  await user.click(screen.getByRole('button', { name: 'Update inputs' }));
  expect(onChange).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Apply time range' }));
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ from: expect.anything(), to: expect.anything() }));
  expect(onChange.mock.calls[0][0].from.toISOString()).toBe('2026-11-01T10:00:00.000Z');
});

it('supports selection when localStorage is blocked', async () => {
  const storage = jest.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('Storage blocked', 'SecurityError');
  });
  try {
    const { user, onChange } = setup();
    await user.type(screen.getByRole('textbox', { name: 'Search quick ranges' }), '2h{Enter}');
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ raw: { from: 'now-2h', to: 'now' } }));
  } finally {
    storage.mockRestore();
  }
});

it('keeps quick-range labels and keyboard selection without conflicting presentation attributes', async () => {
  const { user, onChange } = setup();
  const option = screen.getByRole('checkbox', { name: 'Last 5 minutes' });
  const list = option.closest('ul');
  expect(list).toHaveAttribute('role', 'presentation');
  expect(list).not.toHaveAttribute('aria-roledescription');
  option.focus();
  await user.keyboard('{Enter}');
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ raw: { from: 'now-5m', to: 'now' } }));
});

it('does not apply an empty search but still applies a typed duration', async () => {
  const { user, onChange } = setup();
  const search = screen.getByRole('textbox', { name: 'Search quick ranges' });
  await user.click(search);
  await user.keyboard('{Enter}');
  expect(onChange).not.toHaveBeenCalled();
  await user.type(search, '3h{Enter}');
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ raw: { from: 'now-3h', to: 'now' } }));
});
