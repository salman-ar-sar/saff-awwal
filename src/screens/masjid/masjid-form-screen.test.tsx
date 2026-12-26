/// <reference types="jest" />
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { getCurrentPositionAsync, requestForegroundPermissionsAsync } from 'expo-location';
import { act } from 'react';
import { Linking } from 'react-native';

import { appStore, day, details, dialogs, freshStore, NOW, renderApp } from '../testing';

jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('../testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('../testing').localizationMock());
jest.mock('expo-location', () => ({
  LocationAccuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  await freshStore();
});
afterEach(async () => {
  jest.restoreAllMocks();
  await appStore().close();
});

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));
const type = (label: RegExp, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);
const saved = async () => (await appStore().listMasjids())[0];

async function newForm() {
  const user = await renderApp('/masjid/new');
  await screen.findByLabelText('Name');
  return user;
}
async function chooseTown(query: string, row: RegExp) {
  await press(/^Place, /);
  await fireEvent.changeText(await screen.findByLabelText('Town or city name'), query);
  await fireEvent.press((await screen.findAllByRole('button', { name: row }))[0]!);
}
const use = () => screen.getByRole('button', { name: 'Use this location' });
/** Opens the sheet if it is not open, and pastes. It is read at once, before anything is pressed. */
async function paste(text: string) {
  if (!screen.queryByLabelText(/^Copied location/)) await press('Paste location');
  await type(/^Copied location/, text);
}

test('saves with just a name and a timezone, and says what has no location', async () => {
  await newForm();
  expect(screen.queryByLabelText(/^Latitude/)).not.toBeOnTheScreen();
  expect(screen.getByText(/estimates and Qibla need one/)).toBeOnTheScreen();
  await type(/^Name/, 'Noor');
  await press('This phone’s timezone: Europe/London');
  await press('Save and continue');
  await screen.findByText('How would you like to start for Noor?');
  expect(await saved()).toMatchObject({ latitude: null, longitude: null, locationSource: null, timezone: 'Europe/London' });
});

test('choosing a town fills the city, country, timezone and approximate location', async () => {
  await newForm();
  await type(/^Name/, 'Noor');
  await chooseTown('vadakara', /^Vadakara, Badagara, Kerala, India/);
  expect(await screen.findByRole('button', { name: 'Timezone, Asia/Kolkata' })).toBeOnTheScreen();
  expect(screen.getByText('Using the centre of Vadakara, Kerala, India, which is approximate.')).toBeOnTheScreen();
  await press('Save and continue');
  await screen.findByText('How would you like to start for Noor?');
  expect(await saved()).toMatchObject({
    city: 'Vadakara', country: 'India', timezone: 'Asia/Kolkata', latitude: 11.598, longitude: 75.581, locationSource: 'city',
  });
});

test('an unlisted village can be kept as the city, with no coordinates of its own', async () => {
  await newForm();
  await type(/^Name/, 'Noor');
  await press('Place, Search for a town or city');
  await fireEvent.changeText(await screen.findByLabelText('Town or city name'), 'Kuttiyadi');
  expect(await screen.findByText(/No town matches “Kuttiyadi”.*nearest larger town/)).toBeOnTheScreen();
  await press('Use “Kuttiyadi” as the city');
  expect(screen.getByText(/^No location yet/)).toBeOnTheScreen();
  await press('This phone’s timezone: Europe/London');
  await press('Save and continue');
  await screen.findByText('How would you like to start for Noor?');
  expect(await saved()).toMatchObject({ city: 'Kuttiyadi', latitude: null, longitude: null, locationSource: null });
});

test('the nearest town then gives the location without taking the village name away', async () => {
  await newForm();
  await chooseTown('kozhikode', /^Kozhikode/);
  await press('Place, Kozhikode, Kerala, India, Change town');
  await fireEvent.changeText(await screen.findByLabelText('Town or city name'), 'Kuttiyadi');
  await press('Use “Kuttiyadi” as the city');
  // The other town's centre does not stay behind under the new name.
  expect(screen.getByText(/^No location yet/)).toBeOnTheScreen();
  await chooseTown('vadakara', /^Vadakara/);
  expect(screen.getByRole('button', { name: 'Place, Kuttiyadi, Kerala, India, Change town' })).toBeOnTheScreen();
  expect(screen.getByText('Using the centre of Vadakara, Kerala, India, which is approximate.')).toBeOnTheScreen();
  await press('More details');
  expect(screen.getByLabelText(/^City/)).toHaveDisplayValue('Kuttiyadi');
  expect(screen.getByLabelText(/^Latitude/)).toHaveDisplayValue('11.598');
});

test('the chosen town is shown with its region', async () => {
  await newForm();
  await chooseTown('london', /^London, .*Ontario, Canada/);
  expect(screen.getByRole('button', { name: 'Place, London, Ontario, Canada, Change town' })).toBeOnTheScreen();
  expect(screen.getByText('Ontario, Canada')).toBeOnTheScreen();
});

test('a later town never replaces an exact location without asking', async () => {
  const dialog = dialogs();
  await newForm();
  await paste('11.60801, 75.59102');
  await fireEvent.press(use());
  expect(screen.getByRole('button', { name: /^Location set, Location filled in from what you pasted/ })).toBeOnTheScreen();
  await chooseTown('kozhikode', /^Kozhikode/);
  expect(dialog.title()).toBe('Replace the exact location?');
  await press('More details');
  expect(screen.getByLabelText(/^Latitude/)).toHaveDisplayValue('11.60801');
  expect(screen.getByLabelText(/^City/)).toHaveDisplayValue('Kozhikode');
  await dialog.press('Use town centre');
  expect(screen.getByLabelText(/^Latitude/)).toHaveDisplayValue('11.248');
});

test('explains a pasted location it cannot use, and reads a short plus code against the town', async () => {
  await newForm();
  await paste('https://maps.app.goo.gl/AbC');
  expect(screen.getByText(/short link/)).toBeOnTheScreen();
  await paste('9QCJ+2VX');
  expect(screen.getByText(/Choose the town above first/)).toBeOnTheScreen();
  await paste('somewhere nice');
  expect(screen.getByText(/^No location could be read/)).toBeOnTheScreen();
  expect(use()).toBeDisabled();
  await press('Clear');
  expect(screen.queryByText(/^No location could be read/)).not.toBeOnTheScreen();
  expect(use()).toBeDisabled();
  await press('Cancel');
  await chooseTown('oxford', /^Oxford, .*England/);
  await paste('9QCJ+2VX');
  await fireEvent.press(use());
  await press('More details');
  expect(screen.getByLabelText(/^Latitude/)).toHaveDisplayValue('51.370113');
});

test('says how far a pasted location is from the chosen town before using it', async () => {
  await newForm();
  await paste('11.6011, 75.5873');
  // No town to measure from: what was read, and nothing more.
  expect(screen.getByText('11.6011, 75.5873')).toBeOnTheScreen();
  await press('Cancel');
  await chooseTown('vadakara', /^Vadakara/);
  await paste('11.6011, 75.5873');
  expect(screen.getByText('About 0.8 km from the centre of Vadakara, Kerala, India')).toBeOnTheScreen();
  expect(screen.getByText('Check this looks right for your masjid.')).toBeOnTheScreen();
  // Reading is not using.
  await press('Cancel');
  expect(screen.getByText('Using the centre of Vadakara, Kerala, India, which is approximate.')).toBeOnTheScreen();
  // Far away is pointed out, and still the user's to decide.
  await paste('51.5, -0.12');
  expect(screen.getByText(/^About \d{4} km from the centre of Vadakara/)).toBeOnTheScreen();
  expect(use()).toBeEnabled();
});

test('opens a Google Maps search for the name and town', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await newForm();
  await press('Find in Google Maps');
  expect(open).not.toHaveBeenCalled();
  await type(/^Name/, 'Masjid Noor & Co');
  await chooseTown('kozhikode', /^Kozhikode/);
  expect(screen.getByText('Opens Google Maps and searches for “Masjid Noor & Co, Kozhikode”.')).toBeOnTheScreen();
  await press('Find in Google Maps');
  expect(open).toHaveBeenCalledWith('https://www.google.com/maps/search/?api=1&query=Masjid%20Noor%20%26%20Co%2C%20Kozhikode');
});

test.each([
  ['typed coordinates', async () => {
    await press('More details');
    await type(/^Latitude/, '1.5');
    await type(/^Longitude/, '2.5');
  }, { latitude: 1.5, longitude: 2.5, locationSource: 'manual' }],
  ['a chosen town', () => chooseTown('kozhikode', /^Kozhikode/), { latitude: 11.248, locationSource: 'city' }],
])('a late GPS reading does not overwrite %s', async (_what, edit, expected) => {
  jest.mocked(requestForegroundPermissionsAsync).mockResolvedValue({ granted: true } as never);
  let answer!: (value: never) => void;
  jest.mocked(getCurrentPositionAsync).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  await newForm();
  await type(/^Name/, 'Noor');
  await press('Use my current location');
  await edit();
  await act(async () => answer({ coords: { latitude: 50, longitude: 50 } } as never));
  if (!screen.queryByRole('button', { name: /^Timezone, Asia/ })) await press('This phone’s timezone: Europe/London');
  await press('Save and continue');
  await screen.findByText('How would you like to start for Noor?');
  expect(await saved()).toMatchObject(expected);
});

test('pressing Save twice creates one masjid', async () => {
  await newForm();
  await type(/^Name/, 'Noor');
  await press('This phone’s timezone: Europe/London');
  const button = screen.getByRole('button', { name: 'Save and continue' });
  await act(async () => {
    // Inside one act, React cannot redraw the button as busy between the two presses.
    await fireEvent.press(button);
    await fireEvent.press(button);
  });
  await screen.findByText('How would you like to start for Noor?');
  expect(await appStore().listMasjids()).toHaveLength(1);
});

test('changing the location names the dates with estimates to check, and moves no saved time', async () => {
  const dialog = dialogs();
  const { id } = await appStore().createMasjid(details());
  await appStore().saveDays(id, [
    day('2026-12-24', { estimatedAdhans: ['fajr'] }), day('2026-12-25'), day('2026-12-26', { source: 'estimate_confirmed' }),
  ]);
  const before = await appStore().history(id);
  await renderApp(`/masjid/${id}/edit`);
  await fireEvent.press(await screen.findByRole('button', { name: 'More details' }));
  await type(/^Latitude/, '52');
  await press('Save');
  await waitFor(() => expect(dialog.title()).toBe('Check your estimated times'));
  const body = dialog.alert.mock.calls.at(-1)![1]!;
  expect(body).toMatch(/24/);
  expect(body).toMatch(/26/);
  expect(body).not.toMatch(/25/);
  expect(await appStore().history(id)).toEqual(before);
});

test('says nothing about estimates when only the name changes', async () => {
  const dialog = dialogs();
  const { id } = await appStore().createMasjid(details());
  await appStore().saveDays(id, [day('2026-12-24', { estimatedAdhans: ['fajr'] })]);
  await renderApp(`/masjid/${id}/edit`);
  await fireEvent.changeText(await screen.findByLabelText('Name'), 'Another');
  await press('Save');
  await waitFor(async () => expect((await saved())!.name).toBe('Another'));
  expect(dialog.alert).not.toHaveBeenCalled();
});
