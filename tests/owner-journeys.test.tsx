// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { initialState, odometer, efficiency, validateEntry, type Entry, type State, type Vehicle } from '../src/domain';
import { decryptBackup, encryptBackup, exportCsv, importCsv } from '../src/transfer';
import { RecordForm } from '../src/Forms';
import { Settings } from '../src/Settings';

afterEach(cleanup);
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};

const car: Vehicle = {
  id: 'car',
  name: 'Daily',
  year: 2020,
  make: 'Honda',
  model: 'Fit',
  trim: '',
  vin: '',
  odometer: 50000,
  unit: 'mi',
};
const activity = (id: string, date: string, reading: number, extra: Partial<Entry> = {}): Entry => ({
  id,
  vehicleId: 'car',
  type: 'service',
  date,
  odometer: reading,
  title: id,
  cost: 10,
  currency: 'USD',
  liters: 0,
  full: true,
  provider: '',
  category: 'Oil',
  notes: '',
  corrected: false,
  correction: '',
  ...extra,
});
const garage = (entries: Entry[]): State => ({ ...initialState, vehicles: [car], entries });
const receipt = 'data:image/png;base64,QUJD';

async function reviewCsv(state: State, csv: string) {
  let accept: () => Promise<void> = async () => undefined;
  const save = vi.fn(async (next: State) => void next);
  render(<Settings state={state} save={save} confirm={(_title, _body, action) => (accept = action)} />);
  fireEvent.click(screen.getByRole('button', { name: 'Import / restore' }));
  const file = new File([csv], 'activity.csv', { type: 'text/csv' });
  Object.defineProperty(file, 'text', { value: async () => csv }); // jsdom has no File.text
  fireEvent.change(screen.getByLabelText('Backup or CSV file'), { target: { files: [file] } });
  fireEvent.click(screen.getByRole('button', { name: 'Review import' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Review import' })).toBeNull());
  await accept();
  return save.mock.calls[0][0];
}

describe('a day with several activities', () => {
  it('accepts a midday receipt logged after the evening trip', () => {
    const trip = activity('evening', '2026-11-10', 50100, { type: 'trip', startOdometer: 50000 });
    const fuel = activity('midday', '2026-11-10', 50040, { type: 'fuel', liters: 30 });
    expect(validateEntry(fuel, [trip], car)).toBeNull();
    expect(odometer(car, [trip, fuel])).toBe(50100);
  });
  it('still refuses a reading that goes backwards between days', () => {
    const earlier = activity('earlier', '2026-11-09', 50100);
    expect(validateEntry(activity('later', '2026-11-10', 50040), [earlier], car)).toMatch(/conflicts/);
  });
  it('keeps the order of entries on a day with an odometer correction', () => {
    const before = activity('before', '2026-11-10', 90000);
    const swap = activity('swap', '2026-11-10', 10, { corrected: true, correction: 'New cluster' });
    expect(odometer(car, [before, swap])).toBe(10);
  });
  it('measures fuel economy whichever same-day fill was logged first', () => {
    const fills = [
      activity('b', '2026-11-10', 50300, { type: 'fuel', liters: 37.85411784 }),
      activity('a', '2026-11-10', 50000, { type: 'fuel', liters: 37.85411784 }),
    ];
    expect(efficiency(fills, car).map((item) => Math.round(item.mpg))).toEqual([30]);
  });
});

it('adding old receipts to a new garage never lowers the current odometer', () => {
  expect(odometer(car, [activity('last-year', '2025-03-01', 40000)])).toBe(50000);
});

describe('CSV files that came back from a spreadsheet', () => {
  it('keeps receipts already attached to the updated records', async () => {
    const entry = activity('oil', '2026-11-10', 50100, { receipt, receiptName: 'oil.png' });
    const next = await reviewCsv(garage([entry]), exportCsv([entry]).replace(',10,', ',12,'));
    expect(next.entries[0]).toMatchObject({ cost: 12, receipt, receiptName: 'oil.png' });
  });
  it('reads TRUE and FALSE as Excel writes them', () => {
    const csv = exportCsv([activity('fill', '2026-11-10', 50100, { type: 'fuel', liters: 30 })]);
    expect(importCsv(csv.replace(/true/g, 'TRUE').replace(/false/g, 'FALSE'), ['car'])[0]).toMatchObject({
      full: true,
      corrected: false,
    });
  });
  it('gives back a description that starts with a plus sign unchanged', () => {
    const csv = exportCsv([activity('oil', '2026-11-10', 50100, { title: '+5W-30 oil', notes: "'quoted'" })]);
    expect(csv).toContain("'+5W-30 oil");
    expect(importCsv(csv, ['car'])[0]).toMatchObject({ title: '+5W-30 oil', notes: "'quoted'" });
  });
  it('names the row and the problem when a date was reformatted', () => {
    const csv = exportCsv([activity('oil', '2026-11-10', 50100)]).replace('2026-11-10', '11/10/2026');
    expect(() => importCsv(csv, ['car'])).toThrow(/Row 2.*date.*2026-11-15/i);
  });
});

it('restores the backup of a garage with a dozen photographed receipts', async () => {
  const photo = `data:image/jpeg;base64,${'A'.repeat(4_000_000)}`;
  const entries = Array.from({ length: 12 }, (_, index) =>
    activity(`r${index}`, '2026-11-10', 50100, { receipt: photo }),
  );
  const backup = await encryptBackup(garage(entries), 'correct horse battery');
  expect((await decryptBackup(backup, 'correct horse battery')).entries).toHaveLength(12);
  render(<Settings state={initialState} save={vi.fn()} confirm={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Import / restore' }));
  const file = new File(['{}'], 'garage.backup');
  Object.defineProperty(file, 'size', { value: backup.length });
  fireEvent.change(screen.getByLabelText('Backup or CSV file'), { target: { files: [file] } });
  fireEvent.click(screen.getByRole('button', { name: 'Review import' }));
  await screen.findAllByText(/./);
  await waitFor(() => expect(screen.queryAllByText(/too large/)).toEqual([]));
}, 60_000);

it('editing a fill-up works after switching from gallons to liters', () => {
  const fill = activity('fill', '2026-11-10', 50100, { type: 'fuel', liters: 10 * 3.785411784 });
  const state = { ...garage([fill]), settings: { ...initialState.settings, volume: 'L' as const } };
  render(<RecordForm kind={{ type: 'entry', item: fill }} state={state} selected={car} close={vi.fn()} save={vi.fn()} />);
  expect(screen.getByLabelText<HTMLInputElement>('Quantity (L)').validity.stepMismatch).toBe(false);
});

it('explains a reminder without a date or odometer in plain words', async () => {
  render(<RecordForm kind={{ type: 'schedule' }} state={garage([])} selected={car} close={vi.fn()} save={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Service / reminder'), { target: { value: 'Tires' } });
  fireEvent.change(screen.getByLabelText(/Due date/), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save record' }));
  expect((await screen.findByRole('alert')).textContent).toBe('Choose a due date, a due odometer, or both.');
});
