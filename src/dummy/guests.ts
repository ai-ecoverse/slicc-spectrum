import { Emitter } from '../model/emitter.ts';
import type {
  GuestDraft,
  GuestEvents,
  GuestGateChoices,
  GuestPort,
  GuestSeat,
  GuestWork,
  Message,
} from '../model/types.ts';
import type { Clock } from './clock.ts';

export type GuestsScenario =
  | 'on'
  | 'none'
  | 'unavailable'
  | 'fail'
  | 'policy'
  | 'from-invite'
  | 'work'
  | 'work-note'
  | 'work-off';

type GuestWorkOffer = ReturnType<NonNullable<GuestPort['work']>>;

const hour = 3_600_000;
const day = 24 * hour;
const cap = 30 * day;

export const guestsUnavailable =
  'Guests need the tray hub. Connect this SLICC to a tray to invite one.';

export const guestsRefused = 'The hub couldn’t make a link right now. Try again in a minute.';

export const guestsPolicy: GuestGateChoices = {
  messages: ['user', 'agent', 'cone', 'scoop:*', 'off'],
  tools: ['user', 'agent', 'scoop:*', 'off'],
};

export const guestsWorkNote =
  'Changes to files there run right away. Each command needs approval in this browser.';

export const guestsWorkOff = 'Work without asking is turned off in this demo.';

export const guestsWorkStopped =
  'A program of this guest stopped early, so each step needs approval again.';

export const guestsWorkHeld =
  'Work without asking is paused in this demo, so each step needs approval.';

const working = (scenario: GuestsScenario): boolean =>
  scenario === 'work' || scenario === 'work-note' || scenario === 'work-off';

function workFixtures(now: number): GuestSeat[] {
  const seats: Array<[string, string, GuestWork]> = [
    ['mara', 'Mara', { state: 'free' }],
    ['ines', 'Ines', { state: 'free', note: guestsWorkNote }],
    ['ole', 'Ole', { state: 'asks' }],
    ['jon', 'Jon', { state: 'held', why: guestsWorkStopped, again: true }],
    ['lea', 'Lea', { state: 'held', why: guestsWorkHeld, again: false }],
  ];
  return seats.map(([id, name, work], index) => ({
    id: `seat-${id}`,
    label: `Seat ${index + 1} (${name})`,
    agentId: index % 2 ? 'cone-harbor' : 'cone-sliccy',
    createdAt: now - (index + 1) * hour,
    expiresAt: now + (index + 2) * day,
    gates: { messages: 'user', tools: 'user' },
    connected: index < 2,
    pending: 0,
    work,
  }));
}

export function guestWorkChat(now = Date.now()): Message[] {
  return [
    {
      id: 'gw-1',
      role: 'user',
      text: 'Please sort the notes in my folder by date.',
      createdAt: now - 4 * 60_000,
      origin: 'guest',
      from: 'Seat 1 (Mara)',
      seat: 'seat-mara',
      delivered: 'follow-up',
    },
    {
      id: 'gw-2',
      role: 'assistant',
      status: 'done',
      createdAt: now - 3 * 60_000,
      parts: [
        {
          type: 'tool',
          tool: {
            id: 'gw-t1',
            name: 'bash',
            title: 'Sort the notes by date',
            input: 'sort notes.txt | tee sorted.txt',
            output: '2026-10-02 Call the harbor office\n2026-10-04 Order new buoys',
            status: 'done',
            paths: [],
            unasked: true,
          },
        },
        { type: 'text', text: 'Your notes are in order now, oldest first.' },
      ],
    },
  ];
}

export function guestsFixtures(scenario: GuestsScenario, now = Date.now()): GuestSeat[] {
  if (scenario === 'none' || scenario === 'unavailable') return [];
  if (working(scenario)) return workFixtures(now);
  return [
    {
      id: 'seat-mara',
      label: 'Seat 1 (Mara)',
      agentId: 'cone-sliccy',
      createdAt: now - 2 * hour,
      expiresAt: now + 5 * day + 3 * hour,
      gates: { messages: 'user', tools: 'user' },
      connected: true,
      pending: 2,
    },
    {
      id: 'seat-ole',
      label: 'Seat 2 (Ole)',
      agentId: 'cone-harbor',
      createdAt: now - 3 * day,
      expiresAt: null,
      gates: { messages: 'scoop:quiet-otter', tools: 'agent' },
      connected: false,
      pending: 0,
    },
  ];
}

export class DummyGuests extends Emitter<GuestEvents> implements GuestPort {
  scenario: GuestsScenario;
  #seats: GuestSeat[];
  #clock: Clock;
  #count = 0;
  gates?: () => GuestGateChoices;
  work?: () => GuestWorkOffer;
  setWork?: (id: string, work: 'free' | 'asks') => Promise<void>;

  constructor(scenario: GuestsScenario, clock: Clock) {
    super();
    this.scenario = scenario;
    this.#clock = clock;
    this.#seats = guestsFixtures(scenario);
    this.#policy();
  }

  #policy(): void {
    this.gates = this.scenario === 'policy' ? () => guestsPolicy : undefined;
    const on = working(this.scenario);
    this.work = on ? () => this.#offer() : undefined;
    this.setWork = on ? (id, work) => this.#setWork(id, work) : undefined;
  }

  #offer(): GuestWorkOffer {
    if (this.scenario === 'work-off') return { state: 'off', why: guestsWorkOff };
    return this.scenario === 'work-note'
      ? { state: 'offered', note: guestsWorkNote }
      : { state: 'offered' };
  }

  #worked(work: 'free' | 'asks'): GuestWork {
    const note = this.scenario === 'work-note' ? { note: guestsWorkNote } : {};
    return work === 'free' ? { state: 'free', ...note } : { state: 'asks' };
  }

  async #setWork(id: string, work: 'free' | 'asks'): Promise<void> {
    await this.#clock.sleep(4);
    if (!this.#seats.some((seat) => seat.id === id)) throw new Error('That guest is already gone.');
    if (work === 'free' && this.scenario === 'work-off') throw new Error(guestsWorkOff);
    this.#seats = this.#seats.map((seat) =>
      seat.id === id ? { ...seat, work: this.#worked(work) } : seat
    );
    this.emit('seats', this.#seats);
  }

  list(): readonly GuestSeat[] {
    return this.#seats;
  }

  unavailable(): string | null {
    return this.scenario === 'unavailable' ? guestsUnavailable : null;
  }

  fromInvite(): boolean {
    return this.scenario === 'from-invite';
  }

  setScenario(scenario: GuestsScenario): void {
    this.scenario = scenario;
    this.#seats = guestsFixtures(scenario);
    this.#policy();
    this.emit('unavailable', this.unavailable());
    this.emit('seats', this.#seats);
  }

  async mint(agentId: string, draft: GuestDraft): Promise<{ seat: GuestSeat; url: string }> {
    await this.#clock.sleep(4);
    const refused = this.unavailable() ?? (this.scenario === 'fail' ? guestsRefused : null);
    if (refused) throw new Error(refused);
    this.#count += 1;
    const now = Date.now();
    const seat: GuestSeat = {
      id: `seat-${now.toString(36)}-${this.#count}`,
      label: draft.label,
      agentId,
      createdAt: now,
      expiresAt: draft.expiresAt === null ? null : Math.min(draft.expiresAt, now + cap),
      gates: draft.gates,
      connected: false,
      pending: 0,
      ...(working(this.scenario) ? { work: this.#worked(draft.work ?? 'asks') } : {}),
    };
    this.#seats = [...this.#seats, seat];
    this.emit('seats', this.#seats);
    return { seat, url: `https://www.example.com/guest/${seat.id}#k=Tq7Lm2Vx9Rb4` };
  }

  async revoke(id: string): Promise<void> {
    await this.#clock.sleep(4);
    if (!this.#seats.some((seat) => seat.id === id)) throw new Error('That guest is already gone.');
    this.#seats = this.#seats.filter((seat) => seat.id !== id);
    this.emit('seats', this.#seats);
  }
}
