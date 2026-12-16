import { Emitter } from '../model/emitter.ts';
import type {
  AccessKey,
  Leader,
  LinkedDevice,
  LinkedFolder,
  LinkPairing,
  NetworkExit,
  NetworkLinks,
  NetworkPort,
  NetworkStatus,
  TailnetStatus,
} from '../model/types.ts';
import type { Clock } from './clock.ts';
import type { DummyFiles } from './files.ts';

export type NetworkScenario = 'ok' | 'crest' | 'limited' | 'failing';
export type TailnetScenario = 'off' | 'needs-login' | 'running' | 'failed';
export type LinksScenario =
  | 'none'
  | 'preparing'
  | 'linked'
  | 'reconnecting'
  | 'exit'
  | 'prompt'
  | 'denied'
  | 'remote'
  | 'followers'
  | 'pairing'
  | 'pairing-notray'
  | 'forgotten'
  | 'outdated';

export type LeadersScenario = 'connected' | 'failed' | 'unlinked' | 'disconnected' | 'two';

const minute = 60_000;

const cove: Leader = {
  id: 'https://hub.cove-studio.example',
  name: 'SLICC on cove-studio',
  hub: 'hub.cove-studio.example',
  state: 'connected',
};

const marsh: Leader = {
  id: 'https://tray.marsh-desk.example',
  name: 'SLICC on marsh-desk',
  hub: 'tray.marsh-desk.example',
  state: 'failed',
  error: 'The hub didn’t answer. Check the connection and try again.',
};

export function leadersFixtures(scenario: LeadersScenario): Leader[] {
  if (scenario === 'failed') return [marsh];
  if (scenario === 'unlinked') return [{ ...cove, state: 'unlinked' }];
  if (scenario === 'disconnected') return [{ ...cove, state: 'disconnected' }];
  if (scenario === 'two') return [cove, marsh];
  return [cove];
}

export function networkFixtures(scenario: NetworkScenario, now = Date.now()): NetworkStatus {
  const extensionUrl = 'https://extensions.example/slicc';
  if (scenario === 'ok') {
    return {
      route: 'link',
      health: 'ok',
      detail: 'Linked 2 min ago.',
      failures: [],
      extensionUrl,
      browser: { via: 'link' },
      links: { ...linksFixtures('none').links, devices: [linkedDevices[0]] },
      exit: { kind: 'link', id: 'link-quay' },
    };
  }
  if (scenario === 'crest') {
    return {
      route: 'crest',
      health: 'ok',
      detail: null,
      failures: [],
      extensionUrl,
      browser: { via: 'devtools' },
    };
  }
  if (scenario === 'limited') {
    return {
      route: 'page',
      health: 'limited',
      detail: 'Two sites refused requests from this page.',
      failures: [
        {
          url: 'https://api.tidewatch.example/v2/forecast?port=harbor',
          error: 'Blocked by CORS',
          at: now - 2 * minute,
        },
        {
          url: 'https://feeds.lighthouse.example/notices.xml',
          error: 'Blocked by CORS',
          at: now - 14 * minute,
        },
      ],
      extensionUrl,
      browser: { via: null },
    };
  }
  return {
    route: null,
    health: 'failing',
    detail: 'No route answered. The last request timed out.',
    failures: [
      {
        url: 'https://registry.harbor.example/agent',
        error: 'Timed out after 30 s',
        at: now - 40_000,
      },
      {
        url: 'https://docs.tidewatch.example/',
        error: 'Network unreachable',
        at: now - 3 * minute,
      },
      {
        url: 'https://api.tidewatch.example/v2/tides',
        error: 'Network unreachable',
        at: now - 75 * minute,
      },
    ],
    extensionUrl,
    browser: { via: null },
  };
}

const exitNodes = [
  { id: 'nKeel1CNTRL', name: 'keel-router', online: true },
  { id: 'nMast2CNTRL', name: 'mast-pi', online: true },
  { id: 'nBuoy3CNTRL', name: 'buoy-laptop', online: false },
];

export function tailnetFixtures(scenario: TailnetScenario): TailnetStatus {
  const base = { exitNode: null, exitNodes: [], autoExitNode: false, shieldsUp: true };
  if (scenario === 'needs-login') {
    return { ...base, state: 'needs-login', loginUrl: 'https://login.tailnet.example/a/7f3c2e' };
  }
  if (scenario === 'running') {
    return {
      ...base,
      state: 'running',
      node: { name: 'slicc-harbor', addresses: ['fd7a:115c:a1e0::7', '100.64.12.7'] },
      exitNodes,
      peers: 4,
    };
  }
  if (scenario === 'failed') {
    return {
      ...base,
      state: 'failed',
      detail: 'The coordination server didn’t answer. Check the connection and try again.',
    };
  }
  return { ...base, state: 'off' };
}

const linkedDevices: readonly LinkedDevice[] = [
  {
    id: 'link-quay',
    name: 'slicc on quay-studio',
    host: 'quay-studio.slicc.internal',
    address: '198.18.57.11',
    mode: 'local',
    offers: ['net', 'http', 'ssh'],
    policy: 'every public address, this machine, and the local network',
    exit: true,
    state: 'connected',
    browsers: [{ runtime: 'quay-studio/chrome', name: 'Chrome' }],
    control: { allowed: true, fixed: true },
    folders: [{ name: 'sketches', source: 'quay-studio/sketches', readonly: false }],
  },
  {
    id: 'link-pier',
    name: 'slicc on pier-nuc',
    host: 'pier-nuc.slicc.internal',
    address: '198.18.57.12',
    mode: 'remote',
    offers: ['net', 'ssh'],
    policy: 'every public address and the local network',
    exit: true,
    state: 'connected',
    browsers: [{ runtime: 'pier-nuc/chrome', name: 'Chrome' }],
    control: { allowed: false },
    folders: [
      { name: 'proj', source: 'pier-nuc/proj', readonly: false },
      { name: 'archive', source: 'pier-nuc/archive', readonly: true },
    ],
  },
  {
    id: 'link-dock',
    name: 'slicc on dock-builder',
    host: 'dock-builder.slicc.internal',
    address: '198.18.57.13',
    mode: 'remote',
    offers: ['http'],
    policy: 'this machine',
    exit: false,
    state: 'connected',
    control: { allowed: false },
  },
];

export function folderFiles(folder: LinkedFolder): Record<string, string> {
  return {
    'README.md': `# ${folder.name}\n\nShared from ${folder.source}.\n`,
    'notes.txt': 'Tide tables, rope lengths, and a list of knots to learn.\n',
  };
}

export function joinUrl(rotation = 0): string {
  return `https://join.slicc.example/l/${rotation ? `r${rotation}-` : ''}7Hq2kd9FXw3m`;
}

export function followUrl(rotation = 0): string {
  return `https://seven.slicc.example/#follow=${joinUrl(rotation)}`;
}

const followers: readonly LinkedDevice[] = [
  {
    id: 'link-quay',
    name: 'slicc on quay-studio',
    host: 'quay-studio.slicc.internal',
    address: '198.18.57.11',
    mode: 'local',
    offers: ['net', 'http', 'ssh'],
    exit: true,
    state: 'connected',
    kind: 'cli',
    access: { control: true, browser: true, fixed: true },
  },
  {
    id: 'link-pier',
    name: 'slicc on pier-nuc',
    host: 'pier-nuc.slicc.internal',
    address: '198.18.57.12',
    mode: 'remote',
    offers: ['net', 'ssh'],
    exit: true,
    state: 'connected',
    kind: 'cli',
    access: { control: true, browser: true },
    controlling: 'prompt',
  },
  {
    id: 'link-dock',
    name: 'slicc on dock-builder',
    host: 'dock-builder.slicc.internal',
    address: '198.18.57.13',
    mode: 'remote',
    offers: ['http'],
    exit: false,
    state: 'connected',
    kind: 'cli',
    access: { control: false, browser: false },
  },
  {
    id: 'link-bay',
    name: 'SLICC on bay-laptop',
    host: '',
    address: '',
    mode: 'remote',
    offers: [],
    exit: false,
    state: 'connected',
    kind: 'seven',
    access: { view: true, control: true, terminal: true },
    controlling: 'watch',
    terminals: 1,
  },
  {
    id: 'link-reef',
    name: 'SLICC on reef-phone',
    host: '',
    address: '',
    mode: 'remote',
    offers: [],
    exit: false,
    state: 'connected',
    kind: 'seven',
    access: { view: true, control: false, terminal: false },
    controlling: 'watch',
  },
  {
    id: 'link-tide',
    name: 'SLICC on tide-tablet',
    host: '',
    address: '',
    mode: 'remote',
    offers: [],
    exit: false,
    state: 'connected',
    kind: 'seven',
    asking: true,
    access: { view: false, control: false, terminal: false },
  },
];

export const pairingCode = 'ab12…ef';

export const pairingRefused = 'That isn’t a pairing link from slicc pair.';

export const pairingStopped = 'slicc on this computer stopped answering. Run slicc pair again.';

export const pairedDevice: LinkedDevice = {
  id: 'link-quay',
  name: 'slicc on quay-studio',
  host: 'quay-studio.slicc.internal',
  address: '198.18.57.11',
  mode: 'local',
  kind: 'cli',
  offers: ['net', 'http', 'ssh'],
  exit: true,
  state: 'connected',
  folders: [{ name: 'sketches', source: 'quay-studio/sketches', readonly: false }],
};

export const forgottenDevice: LinkedDevice = {
  ...pairedDevice,
  state: 'offline',
  note: 'SLICC on quay-studio no longer knows this SLICC. Pair it again.',
};

export const outdatedDevice: LinkedDevice = {
  ...pairedDevice,
  note: 'Update slicc to 1.47.0 or later to share this computer’s browsers.',
};

const others = linkedDevices.filter((device) => device.id !== pairedDevice.id);

export function grant(device: LinkedDevice, key: AccessKey, allowed: boolean): LinkedDevice {
  const access = { ...device.access, [key]: allowed };
  if (key === 'view' && !allowed && 'control' in access) access.control = false;
  const next: LinkedDevice = { ...device, access, asking: device.asking && !access.view };
  if (!access.view && !access.control) next.controlling = undefined;
  else if (!access.control && next.controlling === 'prompt') next.controlling = 'watch';
  if (!access.terminal) next.terminals = undefined;
  return next;
}

export function linksFixtures(
  scenario: LinksScenario,
  rotation = 0
): { links: NetworkLinks; exit: NetworkExit } {
  const url = joinUrl(rotation);
  const base = {
    joinUrl: url,
    joinCommand: `npx sliccy@next ${url} follow`,
    followUrl: followUrl(rotation),
    permission: null,
  };
  if (scenario === 'preparing') {
    return {
      links: { ...base, joinUrl: null, joinCommand: null, followUrl: null, devices: [] },
      exit: null,
    };
  }
  if (scenario === 'pairing')
    return { links: { ...base, devices: others, pairing: { state: 'idle' } }, exit: null };
  if (scenario === 'pairing-notray')
    return { links: { devices: others, permission: null, pairing: { state: 'idle' } }, exit: null };
  if (scenario === 'forgotten' || scenario === 'outdated') {
    const device = scenario === 'forgotten' ? forgottenDevice : outdatedDevice;
    return {
      links: { ...base, devices: [device, ...others], pairing: { state: 'idle' } },
      exit: null,
    };
  }
  if (scenario === 'followers') return { links: { ...base, devices: followers }, exit: null };
  if (scenario === 'none') return { links: { ...base, devices: [] }, exit: null };
  if (scenario === 'prompt') {
    return { links: { ...base, devices: [], permission: 'prompt' }, exit: null };
  }
  if (scenario === 'denied') {
    return { links: { ...base, devices: [], permission: 'denied' }, exit: null };
  }
  if (scenario === 'reconnecting') {
    const devices = linkedDevices.map((device) =>
      device.id === 'link-pier' ? { ...device, state: 'reconnecting' as const } : device
    );
    return { links: { ...base, devices }, exit: { kind: 'link', id: 'link-pier' } };
  }
  if (scenario === 'remote') {
    const devices: LinkedDevice[] = linkedDevices.map((device) => {
      if (device.id === 'link-quay') return { ...device, controlling: 'watch' };
      if (device.id === 'link-pier')
        return { ...device, control: { allowed: true }, controlling: 'prompt' };
      return device;
    });
    devices.push({
      id: 'link-reef',
      name: 'slicc on reef-laptop',
      host: 'reef-laptop.slicc.internal',
      address: '198.18.57.14',
      mode: 'remote',
      offers: [],
      exit: false,
      state: 'offline',
      control: { allowed: false },
    });
    return { links: { ...base, devices }, exit: null };
  }
  return {
    links: { ...base, devices: linkedDevices },
    exit: scenario === 'exit' ? { kind: 'link', id: 'link-quay' } : null,
  };
}

export class DummyNetwork extends Emitter<{ network: NetworkStatus }> implements NetworkPort {
  scenario: NetworkScenario;
  #base: NetworkStatus;
  #status: NetworkStatus;
  #clock: Clock;
  #tailnet: TailnetStatus | undefined;
  #links: NetworkLinks | undefined;
  #exit: NetworkExit = null;
  #rotation = 0;
  setExit?: (exit: NetworkExit) => Promise<void>;
  unlink?: (id: string) => Promise<void>;
  setRemoteControl?: (id: string, allowed: boolean) => Promise<void>;
  setAccess?: (id: string, key: AccessKey, allowed: boolean) => Promise<void>;
  rotateJoinUrl?: () => Promise<void>;
  retryLinks?: () => Promise<void>;
  mountFolder?: (source: string) => Promise<string>;
  ejectFolder?: (source: string) => Promise<void>;
  retryLeader?: (id: string) => Promise<void>;
  disconnectLeader?: (id: string) => Promise<void>;
  reconnectLeader?: (id: string) => Promise<void>;
  forgetLeader?: (id: string) => Promise<void>;
  pairComputer?: (url: string) => Promise<void>;
  confirmPairing?: () => Promise<void>;
  cancelPairing?: () => Promise<void>;
  #pairUrl = '';
  #leaders: Leader[] | undefined;
  #files: DummyFiles | undefined;

  constructor(
    scenario: NetworkScenario,
    clock: Clock,
    tailnet?: TailnetScenario,
    links?: LinksScenario,
    files?: DummyFiles,
    leaders?: LeadersScenario
  ) {
    super();
    this.scenario = scenario;
    this.#clock = clock;
    this.#tailnet = tailnet ? tailnetFixtures(tailnet) : undefined;
    if (links) {
      ({ links: this.#links, exit: this.#exit } = linksFixtures(links));
      this.setExit = (exit) => this.#setExit(exit);
      this.unlink = (id) => this.#unlink(id);
      this.setRemoteControl = (id, allowed) => this.#control(id, allowed);
      this.setAccess = (id, key, allowed) => this.#access(id, key, allowed);
      this.rotateJoinUrl = () => this.#rotate();
      this.retryLinks = () => this.#retry();
      this.mountFolder = (source) => this.#mountFolder(source);
      this.ejectFolder = (source) => this.#ejectFolder(source);
      this.pairComputer = (url) => this.#pair(url);
      this.confirmPairing = () => this.#confirmPairing();
      this.cancelPairing = () => this.#cancelPairing();
      this.#files = files;
      files?.on('mounts', (targets) => this.#mounted(targets));
    }
    if (leaders) {
      this.#leaders = leadersFixtures(leaders);
      this.retryLeader = (id) => this.#retryLeader(id);
      this.reconnectLeader = (id) => this.#retryLeader(id);
      this.disconnectLeader = (id) => this.#disconnectLeader(id);
      this.forgetLeader = (id) => this.#dropLeader(id);
    }
    this.#base = networkFixtures(scenario);
    this.#status = this.#with(this.#base);
  }

  #withLeaders(status: NetworkStatus): NetworkStatus {
    const leaders = this.#leaders;
    if (!leaders) return status;
    this.#leaders = leaders.filter((leader) => leader.state !== 'unlinked');
    return { ...status, leaders };
  }

  #leader(id: string, change: Partial<Leader>): void {
    this.#leaders = (this.#leaders as Leader[]).map((leader) => {
      if (leader.id !== id) return leader;
      const { error: _, ...rest } = leader;
      return { ...rest, ...change };
    });
    this.#emit();
  }

  async #retryLeader(id: string): Promise<void> {
    this.#leader(id, { state: 'connecting' });
    await this.#clock.sleep(8);
    this.#leader(id, { state: 'connected' });
  }

  async #disconnectLeader(id: string): Promise<void> {
    await this.#clock.sleep(4);
    this.#leader(id, { state: 'disconnected' });
  }

  async #dropLeader(id: string): Promise<void> {
    await this.#clock.sleep(4);
    this.#leaders = (this.#leaders as Leader[]).filter((leader) => leader.id !== id);
    this.#emit();
  }

  #with(status: NetworkStatus): NetworkStatus {
    return this.#withLeaders(this.#withLinks(status));
  }

  #withLinks(status: NetworkStatus): NetworkStatus {
    const links = this.#links;
    if (!links) return this.#withTailnet(status);
    const exit = this.#exit;
    const direct = status.route === 'link' && exit?.kind !== 'link';
    const base: NetworkStatus = direct
      ? { ...status, route: 'page', detail: null, browser: { via: null } }
      : status;
    const linked = { ...base, links, exit };
    const device =
      exit?.kind === 'link' ? links.devices.find((item) => item.id === exit.id) : undefined;
    const browsing = links.devices.some(
      (item) => item.state === 'connected' && item.browsers?.length
    );
    const routed = this.#withTailnet(
      browsing && linked.browser?.via === null ? { ...linked, browser: { via: 'link' } } : linked
    );
    if (!device) return routed;
    return { ...routed, health: device.state === 'connected' ? 'ok' : 'failing', detail: null };
  }

  #withTailnet(status: NetworkStatus): NetworkStatus {
    const tailnet = this.#tailnet;
    if (!tailnet) return status;
    const exit = tailnet.state === 'running' ? tailnet.exitNode : null;
    if (!exit) return { ...status, tailnet };
    return {
      ...status,
      route: 'tailnet',
      health: 'ok',
      detail: `${exit} carries everything except this computer’s own services.`,
      tailnet,
      exit: this.#links ? status.exit : null,
    };
  }

  #set(tailnet: TailnetStatus): void {
    this.#tailnet = tailnet;
    this.#emit();
  }

  #emit(): void {
    this.#status = this.#with(this.#base);
    this.emit('network', this.#status);
  }

  setLinks(scenario: LinksScenario): void {
    ({ links: this.#links, exit: this.#exit } = linksFixtures(scenario, this.#rotation));
    this.#emit();
  }

  async #setExit(exit: NetworkExit): Promise<void> {
    await this.#clock.sleep(4);
    const links = this.#links as NetworkLinks;
    if (exit?.kind === 'link') {
      const device = links.devices.find((item) => item.id === exit.id);
      if (!device?.exit || device.state !== 'connected') {
        throw new Error('That device can’t carry internet traffic right now.');
      }
    }
    if (this.#tailnet) {
      const node = exit?.kind === 'tailnet' ? exit.node : null;
      await this.setExitNode(node);
    }
    this.#exit = exit;
    this.#emit();
  }

  async #control(id: string, allowed: boolean): Promise<void> {
    await this.#clock.sleep(4);
    const links = this.#links as NetworkLinks;
    const devices = links.devices.map((device) => {
      if (device.id !== id) return device;
      const next = { ...device, control: { ...device.control, allowed } };
      return allowed ? next : { ...next, controlling: undefined };
    });
    this.#links = { ...links, devices };
    this.#emit();
  }

  async #access(id: string, key: AccessKey, allowed: boolean): Promise<void> {
    await this.#clock.sleep(4);
    const links = this.#links as NetworkLinks;
    const devices = links.devices.map((device) =>
      device.id === id ? grant(device, key, allowed) : device
    );
    this.#links = { ...links, devices };
    this.#emit();
  }

  async #unlink(id: string): Promise<void> {
    await this.#clock.sleep(4);
    const links = this.#links as NetworkLinks;
    this.#links = { ...links, devices: links.devices.filter((device) => device.id !== id) };
    if (this.#exit?.kind === 'link' && this.#exit.id === id) this.#exit = null;
    this.#emit();
  }

  #folder(source: string): LinkedFolder {
    const folder = this.#links?.devices
      .flatMap((device) => device.folders ?? [])
      .find((item) => item.source === source);
    if (!folder) throw new Error(`No linked device shares ${source}.`);
    return folder;
  }

  #mark(mounted: (folder: LinkedFolder) => string | undefined): void {
    const links = this.#links as NetworkLinks;
    const devices = links.devices.map((device) =>
      device.folders
        ? {
            ...device,
            folders: device.folders.map((folder) => {
              const { mounted: _, ...rest } = folder;
              const at = mounted(folder);
              return at ? { ...rest, mounted: at } : rest;
            }),
          }
        : device
    );
    this.#links = { ...links, devices };
    this.#emit();
  }

  #mounted(targets: readonly string[]): void {
    this.#mark((folder) => targets.find((target) => target === `/mnt/${folder.source}`));
  }

  async #mountFolder(source: string): Promise<string> {
    const folder = this.#folder(source);
    if (folder.mounted) return folder.mounted;
    const target = `/mnt/${source}`;
    if (this.#files) await this.#files.attach(target, source, folderFiles(folder));
    else await this.#clock.sleep();
    this.#mark((item) => (item.source === source ? target : item.mounted));
    return target;
  }

  async #ejectFolder(source: string): Promise<void> {
    const folder = this.#folder(source);
    if (!folder.mounted) throw new Error(`${source} isn’t mounted.`);
    if (this.#files?.eject) await this.#files.eject(folder.mounted);
    else await this.#clock.sleep();
    this.#mark((item) => (item.source === source ? undefined : item.mounted));
  }

  async #rotate(): Promise<void> {
    await this.#clock.sleep(4);
    this.#rotation += 1;
    const url = joinUrl(this.#rotation);
    this.#links = {
      ...(this.#links as NetworkLinks),
      joinUrl: url,
      joinCommand: `npx sliccy@next ${url} follow`,
      followUrl: followUrl(this.#rotation),
    };
    this.#emit();
  }

  #pairing(pairing: LinkPairing, devices?: readonly LinkedDevice[]): void {
    const links = this.#links as NetworkLinks;
    this.#links = { ...links, pairing, devices: devices ?? links.devices };
    this.#emit();
  }

  async #pair(url: string): Promise<void> {
    await this.#clock.sleep(4);
    if (!/#slicc-pair=./.test(url)) throw new Error(pairingRefused);
    this.#pairUrl = url;
    this.#pairing({ state: 'confirm', code: pairingCode });
  }

  async #confirmPairing(): Promise<void> {
    this.#pairing({ state: 'linking', code: pairingCode });
    await this.#clock.sleep(8);
    if (this.#links?.pairing?.state !== 'linking') return;
    if (this.#pairUrl.includes('fail')) {
      this.#pairing({ state: 'failed', code: pairingCode, error: pairingStopped });
      return;
    }
    const devices = (this.#links as NetworkLinks).devices.filter(
      (device) => device.id !== pairedDevice.id
    );
    this.#pairing({ state: 'linked', code: pairingCode, name: 'SLICC on quay-studio' }, [
      pairedDevice,
      ...devices,
    ]);
  }

  async #cancelPairing(): Promise<void> {
    await this.#clock.sleep(2);
    this.#pairUrl = '';
    this.#pairing({ state: 'idle' });
  }

  async #retry(): Promise<void> {
    await this.#clock.sleep(4);
    const links = this.#links as NetworkLinks;
    const devices = links.devices.length ? links.devices : linkedDevices.slice(0, 1);
    this.#links = { ...links, permission: null, devices };
    this.#emit();
  }

  status(): NetworkStatus {
    return this.#status;
  }

  setScenario(scenario: NetworkScenario): void {
    this.scenario = scenario;
    this.#base = networkFixtures(scenario);
    this.#status = this.#with(this.#base);
    this.emit('network', this.#status);
  }

  async check(): Promise<void> {
    await this.#clock.sleep(4);
    if (this.#tailnet?.state === 'failed') this.#tailnet = tailnetFixtures('running');
    this.#base = networkFixtures(this.scenario);
    this.#status = this.#with(this.#base);
    this.emit('network', this.#status);
  }

  async setTailnet(on: boolean): Promise<void> {
    await this.#clock.sleep(4);
    this.#set(tailnetFixtures(on ? 'needs-login' : 'off'));
  }

  async submitAuthKey(key: string): Promise<void> {
    if (!key.startsWith('tskey-')) {
      throw new Error('That isn’t a Tailscale auth key. Auth keys start with tskey-.');
    }
    this.#set({ ...tailnetFixtures('off'), state: 'starting', detail: 'Joining your tailnet…' });
    await this.#clock.sleep(8);
    this.#set(tailnetFixtures('running'));
  }

  async setExitNode(id: string | null): Promise<void> {
    await this.#clock.sleep(4);
    const tailnet = this.#tailnet ?? tailnetFixtures('running');
    const nodes = tailnet.exitNodes ?? [];
    if (id === 'auto') {
      const node = nodes.find((item) => item.online);
      this.#set({ ...tailnet, autoExitNode: true, exitNode: node?.name ?? null });
      return;
    }
    const node = nodes.find((item) => item.id === id);
    if (id && !node?.online) throw new Error('That exit node is offline.');
    this.#set({ ...tailnet, autoExitNode: false, exitNode: node?.name ?? null });
  }

  async logoutTailnet(): Promise<void> {
    await this.#clock.sleep(4);
    this.#set(tailnetFixtures('needs-login'));
  }
}
