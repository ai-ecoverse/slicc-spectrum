import { Emitter } from '../model/emitter.ts';
import type {
  Account,
  AccountField,
  AccountStatus,
  ConnectOptions,
  McpEdit,
  McpRefusal,
  ModelOption,
  ProviderOption,
  Settings,
  SettingsEvents,
  SettingsPort,
} from '../model/types.ts';
import type { Clock } from './clock.ts';
import { deviceSignIn, lookalikeSignIn, pageSignIn, serverRefusals, signIns } from './fixtures.ts';
import { providerAccount } from './providers.ts';

export const dummySettingsKey = 'slicc-ui.settings';
export const signInClosed = 'The sign-in window was closed before it finished.';

export type DummyTransport = 'none' | 'extension' | 'link';

export type DummyLogin = 'ok' | 'fail' | 'code' | 'url' | 'lookalike';

export type DummyServers = 'owner' | 'view-only' | 'refuse' | 'fail';

export const serverRefused =
  'url holds a literal secret. Put it in a header as ${NAME} and add the value in Settings › MCP servers';
export const serverUnchanged =
  "/etc/slicc/agent/mcp.json isn't valid JSON, so it is unchanged. Fix the file first.";
export const serverUnanswered = 'The agent did not answer.';

function serverAccount(name: string, entry: unknown): Account {
  const { url, token } = entry as { url: string; token?: boolean };
  const address = new URL(url);
  const row = {
    id: `mcp:${name}`,
    provider: name,
    identity: address.host,
    url: `${address.origin}${address.pathname}`,
    group: 'mcp' as const,
  };
  return token
    ? {
        ...row,
        status: 'disconnected',
        auth: 'api-key',
        secret: 'token',
        store: 'vault',
        state: 'needs-secret',
      }
    : { ...row, status: 'connected', auth: 'local', state: 'connected' };
}

function identity(
  id: string,
  account: Account | undefined,
  fields: Record<string, string> | undefined,
  key: boolean
): string {
  if (account?.group === 'mcp') return account.identity;
  if (account?.auth === 'local') return 'On this device';
  if (account?.keyOptional) return fields?.endpoint ?? '';
  if (account?.auth === 'api-key' || key)
    return ['API key', ...chosen(account?.fields, fields)].join(' · ');
  return account?.identity || `${id}-user@example.com`;
}

function https(fields: Record<string, string> | undefined): void {
  if (fields?.endpoint?.includes('://') && !fields.endpoint.startsWith('https://'))
    throw new Error('The endpoint must use https://.');
}

function chosen(
  fields: readonly AccountField[] | undefined,
  values: Record<string, string> | undefined
): string[] {
  return (fields ?? []).flatMap((field) => {
    const option = field.options?.find((candidate) => candidate.value === values?.[field.name]);
    return option ? [option.label] : [];
  });
}

function kept(
  fields: readonly AccountField[] | undefined,
  values: Record<string, string> | undefined
): Pick<Account, 'fields'> {
  if (!(fields && values)) return {};
  return {
    fields: fields.map((field) => ({ ...field, value: values[field.name] ?? field.value })),
  };
}

export class DummySettings extends Emitter<SettingsEvents> implements SettingsPort {
  #settings: Settings;
  #accounts: Account[];
  #models: readonly ModelOption[];
  #storage: Storage | null;
  #clock: Clock;
  #keys: readonly string[];
  #signIns = new Map<string, { before: AccountStatus; stop: () => void }>();
  #gated: boolean;
  #fails: boolean;
  #login: DummyLogin | undefined;
  #transport: DummyTransport | undefined;
  #options: readonly ProviderOption[] = [];
  #servers: DummyServers;
  readonly connects: Array<{
    id: string;
    gesture: boolean | null;
    fields?: Record<string, string>;
    options?: ConnectOptions;
  }> = [];
  readonly serverEdits: Array<{ add: string; entry: unknown } | { remove: string }> = [];
  providers?: () => readonly ProviderOption[];
  remove?: (id: string) => Promise<void>;
  addServer?: (name: string, entry: unknown) => Promise<McpEdit>;
  removeServer?: (id: string) => Promise<McpEdit>;
  refusals?: () => Promise<Record<string, McpRefusal>>;

  constructor(
    defaults: Settings,
    models: readonly ModelOption[],
    accounts: readonly Account[],
    storage: Storage | null,
    clock: Clock,
    keys: readonly string[] = [dummySettingsKey],
    gated = false,
    login?: DummyLogin,
    providers?: readonly ProviderOption[],
    transport?: DummyTransport,
    servers: DummyServers = 'owner'
  ) {
    super();
    this.#transport = transport;
    this.#servers = servers;
    if (servers !== 'view-only') {
      this.addServer = (name, entry) => this.#addServer(name, entry);
      this.removeServer = (id) => this.#removeServer(id);
      this.refusals = async () => serverRefusals;
    }
    if (providers) {
      this.#options = providers;
      this.providers = () =>
        this.#transport === 'none' ? providers.map((option) => this.#block(option)) : providers;
      this.remove = async (id) => this.#drop(id);
    }
    this.#fails = login === 'fail';
    this.#login = login;
    this.#gated = gated;
    this.#keys = keys;
    this.#storage = storage;
    this.#clock = clock;
    this.#models = models;
    this.#accounts = accounts.map((account) => ({ ...account }));
    this.#settings = { ...defaults, ...this.#load() };
  }

  #load(): Partial<Settings> {
    try {
      const saved = this.#keys
        .map((key) => this.#storage?.getItem(key))
        .find((value) => value != null);
      return JSON.parse(saved ?? '{}');
    } catch {
      return {};
    }
  }

  get(): Settings {
    return { ...this.#settings };
  }

  update(patch: Partial<Settings>): void {
    this.#settings = { ...this.#settings, ...patch };
    this.#storage?.setItem(this.#keys[0], JSON.stringify(this.#settings));
    this.emit('settings', this.get());
  }

  models(): readonly ModelOption[] {
    if (!this.#gated) return this.#models;
    const live = new Set(
      this.#accounts
        .filter((account) => account.status === 'connected')
        .map((account) => account.provider)
    );
    return this.#models.filter((option) => live.has(option.provider));
  }

  accounts(): readonly Account[] {
    return this.#accounts.map((account) => this.#block({ ...account }));
  }

  #block<T extends Account | ProviderOption>(row: T): T {
    if (this.#transport !== 'none' || !row.needs) return row;
    return { ...row, blocked: row.needs };
  }

  setTransport(transport: DummyTransport): void {
    this.#transport = transport;
    if (this.providers) this.emit('providers', this.providers());
    this.emit('accounts', this.accounts());
  }

  #set(id: string, patch: Partial<Account>): void {
    this.#accounts = this.#accounts.map((account) => {
      if (account.id !== id) return account;
      const next = { ...account, ...patch };
      if (next.status !== 'signing-in') delete next.signIn;
      return next;
    });
    this.emit('accounts', this.accounts());
  }

  #drop(id: string): void {
    this.#signIns.get(id)?.stop();
    this.#accounts = this.#accounts.filter((account) => account.id !== id);
    this.emit('accounts', this.accounts());
  }

  async #addServer(name: string, entry: unknown): Promise<McpEdit> {
    this.serverEdits.push({ add: name, entry });
    await this.#clock.sleep(10);
    if (this.#servers === 'fail') throw new Error(serverUnanswered);
    if (this.#servers === 'refuse') return { ok: false, code: 'url-secret', reason: serverRefused };
    if (this.#accounts.some((account) => account.id === `mcp:${name}`))
      return {
        ok: false,
        code: 'duplicate',
        reason: `/etc/slicc/agent/mcp.json already has a server called "${name}". Remove it first.`,
      };
    void this.#clock.sleep(20).then(() => {
      this.#accounts = [...this.#accounts, serverAccount(name, entry)];
      this.emit('accounts', this.accounts());
    });
    return { ok: true };
  }

  async #removeServer(id: string): Promise<McpEdit> {
    this.serverEdits.push({ remove: id });
    await this.#clock.sleep(10);
    if (this.#servers === 'fail') throw new Error(serverUnanswered);
    if (this.#servers === 'refuse')
      return { ok: false, code: 'file-invalid', reason: serverUnchanged };
    void this.#clock.sleep(20).then(() => this.#drop(id));
    return { ok: true };
  }

  #add(id: string): boolean {
    const option = this.#options.find((candidate) => candidate.id === id);
    if (!option || this.#accounts.some((account) => account.id === id)) return false;
    this.#accounts = [...this.#accounts, providerAccount(option)];
    this.emit('accounts', this.accounts());
    return true;
  }

  async connect(
    id: string,
    secret?: string,
    fields?: Record<string, string>,
    options?: ConnectOptions
  ): Promise<void> {
    const activation = (globalThis.navigator as Navigator | undefined)?.userActivation;
    this.connects.push({
      id,
      gesture: activation ? activation.isActive : null,
      ...(fields ? { fields } : {}),
      ...(options ? { options } : {}),
    });
    const fresh = this.#add(id);
    try {
      if (!(await this.#connect(id, secret, fields, options?.method === 'key')) && fresh)
        this.#drop(id);
    } catch (error) {
      if (fresh) this.#drop(id);
      throw error;
    }
  }

  async #connect(
    id: string,
    secret: string | undefined,
    fields: Record<string, string> | undefined,
    key: boolean
  ): Promise<boolean> {
    const account = this.#accounts.find((candidate) => candidate.id === id);
    if (account?.origin?.kind === 'plugin' && account.state === 'disabled')
      return this.#turnOn(account);
    const local = account?.auth === 'local';
    const window = !!account && account.auth !== 'api-key' && !local && !key;
    if (window && !(await this.#signIn(account))) return false;
    if (window && this.#fails) {
      this.#set(id, { status: account.status });
      throw new Error(signInClosed);
    }
    if (!window) await this.#clock.sleep(10);
    if (account?.auth === 'api-key' && account.store !== 'vault' && !secret)
      throw new Error(
        `${account.provider} needs ${account.secret === 'token' ? 'a token' : 'an API key'}`
      );
    if ([secret, ...Object.values(fields ?? {})].some((value) => value?.startsWith('bad')))
      throw new Error(`${account?.provider} didn’t accept that key.`);
    if (!account?.keyOptional) https(fields);
    this.#set(id, {
      status: 'connected',
      identity: identity(id, account, fields, key),
      ...(account?.state ? { state: 'connected' as const } : {}),
      ...kept(account?.fields, fields),
    });
    return true;
  }

  async #turnOn(account: Account): Promise<boolean> {
    await this.#clock.sleep(10);
    this.#set(account.id, { state: 'connecting' });
    void this.#clock.sleep(20).then(() => {
      const now = this.#accounts.find((candidate) => candidate.id === account.id);
      if (now?.state !== 'connecting') return;
      this.#set(
        account.id,
        account.auth === 'oauth'
          ? { state: 'needs-auth' }
          : { status: 'connected', state: 'connected' }
      );
    });
    return true;
  }

  #signIn(account: Account): Promise<boolean> {
    const before = this.#signIns.get(account.id)?.before ?? account.status;
    this.#signIns.get(account.id)?.stop();
    this.#set(account.id, { status: 'signing-in', ...this.#hint(account.id) });
    return new Promise((resolve) => {
      const stop = () => {
        this.#signIns.delete(account.id);
        this.#set(account.id, { status: before });
        resolve(false);
      };
      this.#signIns.set(account.id, { before, stop });
      void this.#clock.sleep(100).then(() => {
        if (this.#signIns.get(account.id)?.stop !== stop) return;
        this.#signIns.delete(account.id);
        resolve(true);
      });
    });
  }

  #hint(id: string): Pick<Account, 'signIn'> {
    const scenario = { code: deviceSignIn, url: pageSignIn, lookalike: lookalikeSignIn };
    const signIn =
      this.#login && this.#login in scenario
        ? scenario[this.#login as keyof typeof scenario]
        : signIns.get(id);
    return signIn ? { signIn } : {};
  }

  cancel(id: string): void {
    this.#signIns.get(id)?.stop();
  }

  disconnect(id: string): void {
    const account = this.#accounts.find((candidate) => candidate.id === id);
    const state =
      account?.origin?.kind === 'plugin'
        ? 'disabled'
        : account?.auth === 'oauth'
          ? 'needs-auth'
          : 'needs-secret';
    this.#set(id, { status: 'disconnected', ...(account?.state ? { state } : {}) });
  }
}
