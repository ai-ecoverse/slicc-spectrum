import type { Account, AgentHold, Message, SecretView, SliccModel } from '../model/types.ts';
import { DummyAgent } from './agent.ts';
import { type ApprovalScenario, DummyApprovals } from './approvals.ts';
import { type BrowserScenario, browserHistory, DummyBrowser, drive } from './browser.ts';
import { type CaptureScenario, DummyCapture } from './capture.ts';
import { type ChangesScenario, DummyChanges } from './changes.ts';
import { type Clock, clock } from './clock.ts';
import type { BudgetScenario } from './extras.ts';
import * as extras from './extras.ts';
import { DummyFiles, type MountScenario } from './files.ts';
import * as fixtures from './fixtures.ts';
import { DummyFollow, type FollowScenario } from './follow.ts';
import { DummyGuestFiles, type GuestFilesScenario } from './guest-files.ts';
import { DummyGuests, type GuestsScenario, guestWorkChat } from './guests.ts';
import { DummyImport, type ImportScenario } from './import.ts';
import { DummyLive, DummySwitches, type LiveScenario } from './live.ts';
import { DummyMemory, type MemoryStyle } from './memory.ts';
import { agentSections, DummyMonitor } from './monitor.ts';
import {
  DummyNetwork,
  type LeadersScenario,
  type LinksScenario,
  type NetworkScenario,
  type TailnetScenario,
} from './network.ts';
import { DummyNotices, type NoticeScenario, readOnlyText, startingText } from './notices.ts';
import { DummyPreviews } from './previews.ts';
import { providerAccounts, providerFixtures } from './providers.ts';
import {
  type DummyLogin,
  type DummyServers,
  DummySettings,
  type DummyTransport,
} from './settings.ts';
import { longAsk } from './showcase.ts';
import { DummySprinkles } from './sprinkles.ts';
import { DummySupport, type SupportScenario } from './support.ts';
import { DummyTabs, type TabsScenario } from './tabs.ts';
import { DummyTerminals } from './terminals.ts';
import { DummyTray } from './tray.ts';
import {
  type BetaScenario,
  DummyUpdates,
  type PackageConfirm,
  type PackageScenario,
  type UpdateScenario,
} from './updates.ts';
import { accountRecords, DummyVault, type VaultScenario } from './vault.ts';

export interface DummyOptions {
  delay?: number;
  storage?: Storage | null;
  updates?: UpdateScenario;
  packages?: PackageScenario | 'off';
  confirm?: PackageConfirm;
  beta?: BetaScenario | 'off';
  mounts?: MountScenario | 'off';
  network?: NetworkScenario | 'off';
  tailnet?: TailnetScenario;
  links?: LinksScenario;
  leaders?: LeadersScenario;
  changes?: ChangesScenario;
  notices?: NoticeScenario | 'off';
  tabs?: TabsScenario | 'off';
  approvals?: ApprovalScenario | 'off';
  entry?: 'input' | 'frame';
  asks?: 'long' | 'off';
  live?: LiveScenario | 'off';
  capture?: CaptureScenario;
  switches?: 'capture' | 'off';
  follow?: FollowScenario | 'off';
  vault?: VaultScenario | 'off';
  guests?: GuestsScenario | 'off';
  guestFiles?: GuestFilesScenario | 'off';
  support?: SupportScenario | 'off';
  accounts?: 'settings' | 'vault' | 'dual';
  providers?: 'connected' | 'none' | 'all';
  mcp?: 'moved' | 'states';
  servers?: DummyServers;
  transport?: DummyTransport;
  hold?: AgentHold['reason'] | 'off';
  readonly?: 'version' | 'off';
  agent?: 'ready' | 'starting' | 'waiting' | 'disconnected';
  browser?: BrowserScenario;
  sprinkles?: 'builtin' | 'cones';
  monitor?: 'dummy' | 'agent';
  import?: ImportScenario | 'off';
  login?: DummyLogin;
  budget?: BudgetScenario;
  older?: 'paged' | 'off';
  memory?: MemoryStyle;
  previews?: 'fixtures' | 'off';
}

export interface DummyModel extends SliccModel {
  settings: DummySettings;
  browser: DummyBrowser;
  updates: DummyUpdates;
  network?: DummyNetwork;
  notices?: DummyNotices;
  tabs?: DummyTabs;
  approvals?: DummyApprovals;
  live?: DummyLive;
  capture?: DummyCapture;
  switches?: DummySwitches;
  follow?: DummyFollow;
  vault?: DummyVault;
  guests?: DummyGuests;
  guestFolders?: DummyGuestFiles;
  support?: DummySupport;
  previews?: DummyPreviews;
}

export function vaultAccounts(accounts: readonly Account[]): Account[] {
  return accounts.map((account) =>
    account.auth === 'api-key' || account.id === 'github'
      ? { ...account, store: 'vault' as const }
      : account
  );
}

export const docsUrl = 'https://docs.example/mcp';
export const movedDocs = 'https://docs.eu.example/mcp';

function hinted(login?: DummyLogin): boolean {
  return login === 'code' || login === 'url' || login === 'lookalike';
}

function capturePorts(
  capture: CaptureScenario,
  live: LiveScenario | 'off',
  switches: 'capture' | 'off',
  time: ReturnType<typeof clock>
): { live?: DummyLive; capture?: DummyCapture; switches?: DummySwitches } {
  const livePort =
    live !== 'off' ? new DummyLive(live) : capture === 'off' ? undefined : new DummyLive('empty');
  const switchPort = switches === 'off' ? undefined : new DummySwitches();
  const capturePort =
    capture === 'off' ? undefined : new DummyCapture(capture, time, livePort, switchPort);
  return {
    ...(livePort ? { live: livePort } : {}),
    ...(capturePort ? { capture: capturePort } : {}),
    ...(switchPort ? { switches: switchPort } : {}),
  };
}

function signInChat(
  conversations: Record<string, Message[]>,
  login?: DummyLogin
): Record<string, Message[]> {
  if (!hinted(login)) return conversations;
  return {
    ...conversations,
    'cone-kitchen': conversations['cone-kitchen'].map((message) =>
      message.id === 'k-s3'
        ? {
            ...message,
            account: 'openai-codex',
            text: 'The OpenAI Codex session expired. Log in again to continue.',
          }
        : message
    ),
  };
}

function guestChat(
  conversations: Record<string, Message[]>,
  guests: GuestsScenario | 'off'
): Record<string, Message[]> {
  if (!guests.startsWith('work')) return conversations;
  return {
    ...conversations,
    'cone-sliccy': [...conversations['cone-sliccy'], ...guestWorkChat()],
  };
}

function settingsAccounts(
  accounts: 'settings' | 'vault' | 'dual',
  providers: 'connected' | 'none' | 'all',
  transport?: DummyTransport,
  mcp?: 'moved' | 'states'
): Account[] {
  const rows = listedAccounts(accounts, providers, transport).map((account) =>
    mcp === 'moved' && account.id === 'mcp:docs' ? { ...account, url: movedDocs } : account
  );
  return mcp === 'states' ? [...rows, ...fixtures.serverStates] : rows;
}

function listedAccounts(
  accounts: 'settings' | 'vault' | 'dual',
  providers: 'connected' | 'none' | 'all',
  transport?: DummyTransport
): Account[] {
  const all =
    accounts === 'settings'
      ? fixtures.accounts
      : [
          ...vaultAccounts(fixtures.accounts),
          ...(accounts === 'dual' ? [fixtures.dualAccount] : []),
        ];
  if (providers === 'all') return providerAccounts(all, transport === 'none' ? 'none' : undefined);
  return all.map((account) =>
    providers === 'none' && account.group !== 'mcp'
      ? { ...account, status: 'disconnected' as const, identity: '' }
      : account
  );
}

function vaultRecords(
  accounts: 'settings' | 'vault' | 'dual',
  mcp?: 'moved' | 'states'
): SecretView[] {
  if (accounts === 'settings') return [];
  return accountRecords(Date.now(), mcp === 'moved' ? docsUrl : undefined);
}

function dummyVault(
  vault: VaultScenario | 'off',
  entry: 'input' | 'frame',
  time: Clock,
  records: readonly SecretView[]
): DummyVault | undefined {
  if (vault === 'off') return undefined;
  const port = new DummyVault(vault, time, records);
  if (entry === 'input') port.enter = undefined;
  return port;
}

function guestPorts(
  guests: GuestsScenario | 'off',
  guestFiles: GuestFilesScenario | 'off',
  time: Clock,
  files: DummyFiles,
  vault: DummyVault | undefined
): { guests?: DummyGuests; guestFolders?: DummyGuestFiles } {
  const port = guests === 'off' ? undefined : new DummyGuests(guests, time);
  return {
    ...(port ? { guests: port } : {}),
    ...(guestFiles === 'off'
      ? {}
      : { guestFolders: new DummyGuestFiles(guestFiles, time, files, vault, port) }),
  };
}

function importPort(scenario: ImportScenario | 'off', agent: DummyAgent, time: Clock): void {
  if (scenario === 'off') return;
  const port = new DummyImport(scenario, agent, time);
  agent.importProfile = port.importProfile.bind(port);
  agent.importCancel = port.importCancel.bind(port);
  agent.importing = port.importing.bind(port);
}

function noticesPort(
  agent: DummyAgent,
  time: Clock,
  notices: NoticeScenario | 'off',
  readonly: 'version' | 'off',
  arrival: 'ready' | 'starting' | 'waiting' | 'disconnected'
): DummyNotices | null {
  if (readonly !== 'off') agent.setReadOnly(readOnlyText);
  const starting = arrival === 'starting' || arrival === 'waiting';
  if (arrival === 'disconnected') agent.withhold(null);
  if (starting) agent.withhold(startingText, arrival === 'starting' ? 100 : undefined);
  const notice = readonly !== 'off' ? 'readonly' : starting ? 'starting' : notices;
  const port = notice === 'off' ? null : new DummyNotices(notice, time);
  if (port && readonly !== 'off') agent.on('readOnly', (text) => port.readOnly(Boolean(text)));
  if (port && starting) agent.on('starting', (line) => port.starting(Boolean(line)));
  return port;
}

export function createDummyModel({
  delay = 30,
  storage = null,
  updates = 'current',
  packages = 'off',
  confirm,
  beta = 'off',
  mounts = 'off',
  network = 'limited',
  tailnet,
  links,
  leaders,
  changes = 'files',
  notices = 'off',
  tabs = 'off',
  approvals = 'off',
  asks = 'off',
  live = 'off',
  capture = 'off',
  switches = 'off',
  follow = 'off',
  vault = 'off',
  entry = 'input',
  guests = 'off',
  guestFiles = 'off',
  support = 'off',
  accounts = 'settings',
  providers = 'connected',
  mcp,
  servers = 'owner',
  transport,
  hold = 'off',
  readonly = 'off',
  agent: arrival = 'ready',
  browser: scenario = 'idle',
  sprinkles = 'builtin',
  monitor = 'dummy',
  import: imports = 'off',
  login,
  budget = 'plain',
  older = 'off',
  memory: memoryStyle = 'legacy',
  previews = 'fixtures',
}: DummyOptions = {}): DummyModel {
  const time = clock(delay);
  const capturePortsOn = capturePorts(capture, live, switches, time);
  const mount =
    mounts === 'off'
      ? null
      : { scenario: mounts, point: fixtures.mountPoint, files: fixtures.mounted };
  const pending = changes === 'git' ? [...fixtures.pending, fixtures.skillEdit] : fixtures.pending;
  const files = new DummyFiles(fixtures.files, fixtures.directories, pending, time, mount);
  const browser = new DummyBrowser(scenario === 'off' ? [] : fixtures.tabs, time, {
    history: browserHistory(scenario),
    controlled: scenario === 'driving' ? ['tab-preview', 'tab-pull'] : [],
  });
  const chats = guestChat(signInChat(fixtures.conversations, login), guests);
  const agent = new DummyAgent(
    fixtures.agents,
    asks === 'long' ? { ...chats, 'cone-kitchen': [...chats['cone-kitchen'], longAsk()] } : chats,
    { files, browser },
    time,
    fixtures.queues,
    extras.frozen
  );
  const stop = agent.stop.bind(agent);
  agent.stop = (agentId: string) => {
    stop(agentId);
    browser.release(agentId);
  };
  importPort(imports, agent, time);
  if (older === 'paged') agent.paginate(6, 4);
  if (hold !== 'off') agent.setHold({ reason: hold, held: 2 });
  const noticePort = noticesPort(agent, time, notices, readonly, arrival);
  const vaultPort = dummyVault(vault, entry, time, vaultRecords(accounts, mcp));
  if (scenario === 'driving') void browser.run(drive);
  const base = {
    agent,
    files,
    browser,
    terminals: new DummyTerminals(fixtures.terminals, files, time),
    settings: new DummySettings(
      fixtures.defaults,
      providers === 'none' ? [...fixtures.models, ...fixtures.laterModels] : fixtures.models,
      [
        ...settingsAccounts(accounts, providers, transport, mcp),
        ...(hinted(login) ? [fixtures.codexAccount] : []),
      ],
      storage,
      time,
      undefined,
      providers === 'none',
      login,
      providers === 'all' ? providerFixtures : undefined,
      transport,
      servers
    ),
    memory: new DummyMemory(
      extras.memories,
      () => [
        { id: 'global', label: 'Everyone' },
        ...agent
          .list()
          .filter((cone) => cone.kind === 'cone')
          .map((cone) => ({ id: cone.id, label: cone.name, group: 'cones' as const })),
        { id: 'role:reviewer', label: 'reviewer', group: 'roles' },
      ],
      memoryStyle
    ),
    sprinkles: new DummySprinkles(
      sprinkles === 'cones' ? [...extras.sprinkles, ...extras.coneSprinkles] : extras.sprinkles,
      agent,
      files
    ),
    tray: new DummyTray(extras.trayWith(budget), time),
    updates: new DummyUpdates(updates, time, {
      ...(packages === 'off' ? {} : { packages }),
      ...(beta === 'off' ? {} : { beta }),
      confirm,
    }),
    ...(network === 'off'
      ? {}
      : { network: new DummyNetwork(network, time, tailnet, links, files, leaders) }),
    ...(changes === 'files' ? {} : { changes: new DummyChanges(files, changes === 'git') }),
    ...(noticePort ? { notices: noticePort } : {}),
    ...(tabs === 'off' ? {} : { tabs: new DummyTabs(tabs, time) }),
    ...(approvals === 'off'
      ? {}
      : { approvals: new DummyApprovals(approvals, time, vaultPort, { files, agent }) }),
    ...capturePortsOn,
    ...(follow === 'off' ? {} : { follow: new DummyFollow(follow, time) }),
    ...(vaultPort ? { vault: vaultPort } : {}),
    ...guestPorts(guests, guestFiles, time, files, vaultPort),
    ...(support === 'off' ? {} : { support: new DummySupport(support, time) }),
    ...(previews === 'off' ? {} : { previews: new DummyPreviews(time) }),
  };
  base.vault?.on('status', (status) => {
    if (!status.locked && agent.hold()?.reason === 'locked') agent.setHold(null);
  });
  return {
    ...base,
    monitor: new DummyMonitor(base, monitor === 'agent' ? agentSections : undefined),
  };
}
