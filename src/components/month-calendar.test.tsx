import { screen, within } from '@testing-library/react-native';

import { appStore, details, freshStore, NOW, renderApp } from '@/screens/testing';

jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('@/screens/testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('@/screens/testing').localizationMock());

afterEach(async () => {
  jest.restoreAllMocks();
  await appStore().close();
});

test('every date stands in its own weekday column, in whole weeks of seven equal cells', async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  await (await freshStore()).createMasjid(details());
  await renderApp('/dates');
  await screen.findByRole('button', { name: /25 December 2026, 16 Rajab/ });
  const weeks = screen.getAllByTestId('week');
  const columns = new Map<string, Set<number>>();
  let dates = 0;
  for (const week of weeks) {
    const cells = week.children.filter((c) => typeof c !== 'string');
    expect(cells).toHaveLength(7);
    cells.forEach((cell, column) => {
      const label = cell.props.accessibilityLabel as string | undefined;
      if (!label) return;
      dates += 1;
      const weekday = label.split(',')[0] ?? '';
      columns.set(weekday, (columns.get(weekday) ?? new Set()).add(column));
    });
    expect(within(week).queryAllByRole('button').length).toBeGreaterThan(0);
  }
  expect(dates).toBe(31);
  expect(columns.size).toBe(7);
  for (const column of columns.values()) expect(column.size).toBe(1);
});
