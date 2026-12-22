import Papa from 'papaparse';
import { entrySchema, parseState, type Entry, type State } from './domain';

/** Browsers cannot hold a much longer string, so a bigger backup could be neither written nor read. */
export const maxBackupBytes = 400_000_000;
const tooLarge = 'This garage is too large for one backup file (400 MB). Remove some photos or receipts first.';

function encode(bytes: Uint8Array) {
  let text = '';
  for (let start = 0; start < bytes.length; start += 32768) {
    text += String.fromCharCode(...bytes.subarray(start, start + 32768));
  }
  return btoa(text);
}
function decode(text: string) {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}
async function key(password: string, salt: Uint8Array<ArrayBuffer>) {
  if (password.length < 10) throw new Error('Use a password with at least 10 characters.');
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' },
    raw,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
export async function encryptBackup(state: State, password: string) {
  const attachments = [...state.vehicles.map((item) => item.photo), ...state.entries.map((item) => item.receipt)]
    .concat(state.warranties.map((item) => item.receipt))
    .reduce((sum, item) => sum + (item?.length ?? 0), 0);
  if (attachments * 1.35 > maxBackupBytes) throw new Error(tooLarge); // Base64 adds a third
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await key(password, salt),
    new TextEncoder().encode(JSON.stringify(state)),
  );
  return JSON.stringify({
    format: 'motorfolio-aes256-v1',
    salt: encode(salt),
    iv: encode(iv),
    data: encode(new Uint8Array(encrypted)),
  });
}
export async function decryptBackup(text: string, password: string) {
  try {
    const source = JSON.parse(text);
    if (source.format !== 'motorfolio-aes256-v1') throw new Error('Unrecognized backup');
    const clear = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: decode(source.iv) },
      await key(password, decode(source.salt)),
      decode(source.data),
    );
    return parseState(JSON.parse(new TextDecoder().decode(clear)));
  } catch {
    throw new Error('Could not unlock this backup. Check the password and file.');
  }
}
export function exportCsv(entries: Entry[]) {
  return Papa.unparse(
    entries.map((entry) => {
      const copy = { ...entry, startOdometer: entry.startOdometer, receiptName: entry.receiptName };
      delete copy.receipt;
      return copy;
    }),
    { escapeFormulae: true },
  );
}
export function importCsv(text: string, vehicleIds: string[]): Entry[] {
  const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true });
  if (parsed.errors.length) throw new Error('CSV could not be read. Export a CSV first to see the required columns.');
  return parsed.data.map((raw, index) => {
    const row = Object.fromEntries(Object.entries(raw).map(([name, value]) => [name, unescapeFormula(value)]));
    const result = entrySchema.safeParse({
      ...row,
      odometer: Number(row.odometer),
      cost: Number(row.cost),
      liters: Number(row.liters),
      full: isTrue(row.full),
      corrected: isTrue(row.corrected),
      startOdometer: row.startOdometer ? Number(row.startOdometer) : undefined,
    });
    if (!result.success) {
      const column = String(result.error.issues[0].path[0] ?? 'record');
      const hint = column === 'date' ? ' Dates must look like 2026-11-15.' : '';
      throw new Error(`Row ${index + 2}: the ${column} column has a value that cannot be used.${hint}`);
    }
    if (!vehicleIds.includes(result.data.vehicleId))
      throw new Error('Import the matching vehicle before its activity records.');
    return result.data;
  });
}
/** Spreadsheets rewrite true as TRUE. */
const isTrue = (value: string | undefined) => value?.trim().toLowerCase() === 'true';
/** Undo the apostrophe that the export puts before text a spreadsheet would run as a formula. */
const unescapeFormula = (value: string) => value.replace(/^'(?=[=+\-@\t\r])/, '');
/** A CSV has no receipt files, so a record it updates keeps the receipt it already has. */
export function mergeCsv(current: Entry[], imported: Entry[]): Entry[] {
  const existing = new Map(current.map((entry) => [entry.id, entry]));
  const ids = new Set(imported.map((entry) => entry.id));
  return [
    ...current.filter((entry) => !ids.has(entry.id)),
    ...imported.map((entry) => {
      const { receipt, receiptName } = existing.get(entry.id) ?? {};
      return receipt ? { ...entry, receipt, receiptName } : entry;
    }),
  ];
}
