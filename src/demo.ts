import { initialState, toLiters, today, type Entry, type State } from './domain';

/** Dates are relative to today, so the demo never looks overdue or abandoned. */
export function demoState(now = today()): State {
  const day = (offset: number) =>
    new Date(Date.parse(`${now}T12:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
  const records: [string, number, number, number, boolean][] = [
    [day(-152), 38200, 12.2, 45.75, true],
    [day(-135), 38560, 11.8, 42.36, true],
    [day(-114), 38930, 12.0, 43.68, true],
    [day(-89), 39100, 5.2, 19.19, false],
    [day(-72), 39360, 8.3, 31.12, true],
    [day(-50), 39750, 12.1, 44.77, true],
    [day(-6), 40160, 12.4, 46.5, true],
  ];
  const entries: Entry[] = records.map(([date, odo, gallons, cost, full], index) => ({
    id: `demo-fuel-${index}`,
    vehicleId: 'demo-vehicle',
    type: 'fuel',
    date,
    odometer: odo,
    title: 'Regular unleaded',
    cost,
    currency: 'USD',
    liters: toLiters(gallons, 'gal'),
    full,
    provider: 'Neighborhood fuel station',
    category: 'Fuel',
    notes: 'Demonstration record',
    corrected: false,
    correction: '',
  }));
  entries.push({
    id: 'demo-service',
    vehicleId: 'demo-vehicle',
    type: 'service',
    date: day(-12),
    odometer: 40020,
    title: 'Oil & filter change',
    cost: 78.5,
    currency: 'USD',
    liters: 0,
    full: false,
    provider: 'Oak Street Auto',
    category: 'Oil',
    notes: 'Demonstration record',
    corrected: false,
    correction: '',
  });
  entries.push({
    id: 'demo-tires',
    vehicleId: 'demo-vehicle',
    type: 'service',
    date: day(-42),
    odometer: 39830,
    title: 'Tire rotation & inspection',
    cost: 35,
    currency: 'USD',
    liters: 0,
    full: false,
    provider: 'Oak Street Auto',
    category: 'Tires',
    notes: 'Demonstration record',
    corrected: false,
    correction: '',
  });
  return {
    ...initialState,
    demo: true,
    entries,
    vehicles: [
      {
        id: 'demo-vehicle',
        name: 'The daily driver',
        year: 2022,
        make: 'Honda',
        model: 'Civic',
        trim: 'EX Sedan',
        vin: '',
        odometer: 38200,
        unit: 'mi',
      },
      {
        id: 'demo-weekender',
        name: 'Weekend explorer',
        year: 2020,
        make: 'Subaru',
        model: 'Outback',
        trim: 'Premium',
        vin: '',
        odometer: 26740,
        unit: 'mi',
      },
    ],
    schedules: [
      {
        id: 'demo-schedule',
        vehicleId: 'demo-vehicle',
        title: 'Check tire pressure',
        dueDate: day(11),
        dueOdometer: 40500,
        leadDays: 14,
        leadDistance: 500,
        completed: false,
      },
      {
        id: 'demo-inspect',
        vehicleId: 'demo-vehicle',
        title: 'Annual inspection',
        dueDate: day(30),
        dueOdometer: 0,
        leadDays: 14,
        leadDistance: 0,
        completed: false,
      },
    ],
  };
}
