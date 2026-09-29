// What this device is to Mors. A Group Leader device keeps a key for each group it
// created. A player's phone keeps its seat: the group it joined and the token
// that proves it is that player. The EXCO passcode, once unlocked, works as
// a Group Leader key for every group.

const OGL_KEY = 'mors.ogl-keys';
const SEAT_KEY = 'mors.seat';
const PIN_KEY = 'mors.exco-pin';

export interface Seat {
  groupId: string;
  playerId: string;
  token: string;
}

function read<T>(store: () => Storage, key: string): T | null {
  try {
    const v = store().getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

function write(store: () => Storage, key: string, value: unknown) {
  try {
    if (value == null) store().removeItem(key);
    else store().setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: the device just won't remember */
  }
}

const local = () => localStorage;
const session = () => sessionStorage;

export const oglKeys = () => read<Record<string, string>>(local, OGL_KEY) ?? {};

export function saveOglKey(groupId: string, key: string) {
  write(local, OGL_KEY, { ...oglKeys(), [groupId]: key });
}

export const excoPin = () => read<string>(session, PIN_KEY);
export const saveExcoPin = (pin: string | null) => write(session, PIN_KEY, pin);

/** The key this device uses to act as a group's Group Leader, if it has one. */
export const keyFor = (groupId: string): string | null => oglKeys()[groupId] ?? excoPin();

export const seat = () => read<Seat>(local, SEAT_KEY);
export const saveSeat = (s: Seat | null) => write(local, SEAT_KEY, s);
