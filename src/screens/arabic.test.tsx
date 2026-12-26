import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { appStore, day, details, freshStore, NOW, renderApp, TODAY } from './testing';

jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('./testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('./testing').localizationMock());
jest.mock('expo-location', () => ({ getForegroundPermissionsAsync: async () => ({ granted: false }) }));

let id = '';
beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  await freshStore();
  await appStore().updateSettings({ language: 'ar', timeFormat: '12h' });
});
afterEach(async () => {
  jest.restoreAllMocks();
  await appStore().close();
});
const withMasjid = async () => {
  id = (await appStore().createMasjid(details({ name: 'مسجد النور', city: null, country: null }))).id;
  await appStore().saveDays(id, [day(TODAY, { estimatedAdhans: ['fajr'], khutbah: 780 }), day('2026-12-24')]);
};

interface Node { props?: Record<string, unknown>; children?: (Node | string)[] | null }
/** Everything a user could read or hear on the screen. */
function words(node: Node | string | (Node | string)[] | null, out: string[] = []): string[] {
  if (node === null) return out;
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => words(n, out));
  else {
    for (const p of ['accessibilityLabel', 'accessibilityHint', 'title', 'headerTitle']) {
      if (typeof node.props?.[p] === 'string') out.push(node.props[p]);
    }
    words(node.children ?? null, out);
  }
  return out;
}

test.each([
  ['welcome', () => '/', 'مواقيت الصلاة في مسجدك', false],
  ['add masjid', () => '/masjid/new', 'استخدام موقعي الحالي', false],
  ['first times', () => `/masjid/${id}/first-times`, 'إدخال الأوقات بنفسك', true],
  ['calculated times', () => `/masjid/${id}/calculate`, 'ملء الأوقات', true],
  ['editor', () => `/masjid/${id}/timetable`, 'حفظ التغييرات', true],
  ['editor with nothing saved', () => `/masjid/${id}/timetable?date=2026-12-27`, 'لا أوقات محفوظة بعد', true],
  ['monthly timetable', () => `/masjid/${id}/monthly`, 'الشهر كاملًا', true],
  ['history', () => `/masjid/${id}/history`, 'تاريخان محفوظان في ديسمبر', true],
  ['dates', () => '/dates', 'التواريخ', true],
  ['masjids', () => '/masjids', 'معروض في شاشة اليوم', true],
  ['home', () => '/', 'بعد 3 ساعات و5 دقائق', true],
  ['settings', () => '/settings', 'المظهر', true],
  ['qibla', () => '/qibla', '119°، الجنوب الشرقي', true],
  ['backup', () => '/backup', 'اختيار ملف', true],
  ['Iqama rules', () => `/masjid/${id}/iqama`, 'قواعد الإقامة', true],
  ['an estimated day', () => `/masjid/${id}/day?date=2026-12-26`, 'أوقات تقديرية', true],
  ['a saved day', () => `/masjid/${id}/day?date=2026-12-24`, 'تصحيح الأوقات المحفوظة', true],
  ['one-day changes', () => `/masjid/${id}/change`, 'حفظ لهذا اليوم', true],
  ['estimates', () => `/masjid/${id}/estimates`, 'تقديرات الأذان', true],
  ['Hijri date', () => `/masjid/${id}/hijri`, 'التاريخ الهجري', true],
] satisfies [string, () => string, string, boolean][])('%s is Arabic throughout and laid out right to left', async (_name, url, expected, seeded) => {
  if (seeded) await withMasjid();
  await renderApp(url());
  expect(await screen.findByText(expected)).toBeOnTheScreen();
  // The only Latin text allowed is a timezone name and the English language's own name.
  const latin = words(screen.toJSON() as Node).filter((w) => /[A-Za-z]{2,}/.test(w.replace(/Europe\/London|English/g, '')));
  expect(latin).toEqual([]);
  const directions = screen.container.queryAll((n) => StyleSheet.flatten(n.props.style)?.direction === 'rtl');
  expect(directions.length).toBeGreaterThan(0);
});

test('the day line is Arabic throughout, with the reading order kept', async () => {
  await withMasjid();
  await appStore().updateSettings({ homeView: 'day_line' });
  await renderApp();
  expect(await screen.findByRole('header', { name: 'أذان الظهر، 12:05 م، بعد 3 ساعات و5 دقائق' })).toBeOnTheScreen();
  expect(screen.getByTestId('runner', { includeHiddenElements: true })).toBeTruthy();
  const latin = words(screen.toJSON() as Node).filter((w) => /[A-Za-z]{2,}/.test(w.replace(/Europe\/London|English/g, '')));
  expect(latin).toEqual([]);
});

test('Arabic labels use the right plural and mark estimates', async () => {
  await withMasjid();
  await renderApp();
  expect(await screen.findByLabelText('إقامة الظهر، 12:45 م، بعد الأذان بـ40 دقيقة')).toBeOnTheScreen();
  expect(screen.getByLabelText('أذان الفجر، 6:15 ص، تقديري')).toBeOnTheScreen();
  expect(screen.getAllByText('الجمعة 25 ديسمبر').length).toBeGreaterThan(0);
});
