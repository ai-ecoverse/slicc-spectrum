# slicc-spectrum

![A crystal ball scatters sunlight in many colours over a row of felt buttons and switches](https://raw.githubusercontent.com/ai-ecoverse/slicc-spectrum/main/docs/hero.webp)

SLICC's user interface as web components: a terminal, `<slicc-terminal>`, and the whole app shell, `<slicc-app>`, built with Lit on [Spectrum 2](https://spectrum.adobe.com/) ([Spectrum Web Components](https://opensource.adobe.com/spectrum-web-components/)) and [dockview](https://dockview.dev/), in light and dark, for phones, tablets and desktops.

The UI never talks to the kernel, the agent or the browser itself.
It renders a typed model, `SliccModel` in [`src/model/types.ts`](src/model/types.ts), with one port per backend: agents and chat, files, terminals, browser, settings, vault, approvals, network and more.
A host fills those ports, so the same UI runs wherever SLICC runs:

- [slicc-bios](https://github.com/ai-ecoverse/slicc-bios#ui) is the main embedder: it boots SLICC 7 in the browser and wires every port to the real system.
- A **dummy model** (`/dummy`) streams invented replies and tool calls with timers, for design work, screenshots and tests.
- A **kernel model** (`/kernel`) backs files and terminals with [slicc-kernel](https://github.com/ai-ecoverse/slicc-kernel#api) alone, for pages without an agent.

## Install

```sh
npm install @ai-ecoverse/slicc-spectrum
```

The terminal and kernel-model examples below also need slicc-kernel, which this package doesn't depend on: add it with `npm install @ai-ecoverse/slicc-kernel` if you use them.

| Import | What it is |
| :--- | :--- |
| `@ai-ecoverse/slicc-spectrum` | `<slicc-terminal>` and `kernelBackend` (`dist/slicc-terminal.js`) |
| `@ai-ecoverse/slicc-spectrum/ui` | `<slicc-app>`, every panel, `surfaces`, `confirm`, `prompt` and `panelCommand` (`dist/slicc-ui.js`) |
| `@ai-ecoverse/slicc-spectrum/dummy` | `createDummyModel`, `createGuestModel` and their fixtures (`dist/slicc-dummy.js`) |
| `@ai-ecoverse/slicc-spectrum/kernel` | `createKernelModel`, `KernelFiles`, `KernelTerminals` and `idleModel` (`dist/slicc-kernel-model.js`) |
| `@ai-ecoverse/slicc-spectrum/swc.css` | the pinned Spectrum stylesheet with its tokens inlined, for a page that puts UI elements straight into the document |
| `@ai-ecoverse/slicc-spectrum/dip-fences.json` | the test corpus for which ` ```shtml ` blocks in a reply become live dips |

`dist/` is plain ESM with no bare imports and nothing loaded from a CDN (syntax highlighting and the terminal's VT core are WebAssembly inside `dist/`), so it can be served as static files, also from OPFS through the slicc-bios service worker, and works offline.
TypeScript declarations are in `dist/types/`, with the types of the packages bundled into `dist/` (Lit, dockview) inlined, so they type-check with only this package installed.
Building needs Node 24 or later.

**Fonts.** Text is Adobe Clean Spectrum VF, falling back to Adobe Clean, and code is Source Code Pro, which ships in `dist/fonts/`.
Adobe Clean can't ship in a public package, so the host provides it: `variableFont` on `<slicc-app>` is the variable font's URL (default: the Adobe Fonts file React Spectrum S2 uses; `null` leaves it out), and `fontBase` the folder with `AdobeClean-{Regular,Medium,Bold,ExtraBold}.otf` (default `/fonts/`).
Without them, text falls back face by face to the system font.

## Use

### A terminal

In a module that a bundler or an import map resolves:

```js
import { createKernel } from '@ai-ecoverse/slicc-kernel';
import { kernelBackend } from '@ai-ecoverse/slicc-spectrum';

const kernel = await createKernel({ root: await navigator.storage.getDirectory() });
const terminal = document.querySelector('slicc-terminal');
terminal.backend = kernelBackend(kernel, { cwd: '/home' });
await terminal.ready;
terminal.focus();
```

`kernelBackend(kernel, { argv, cwd, user, env })` runs `bash -i` by default, as `root` unless `user` says otherwise.
Any other backend works too: it implements `open(sink, size)` and returns a session with `write`, `resize`, an optional `signal` and `close` (the types are `TerminalBackend`, `TerminalSink` and `TerminalSession` in the package's declarations).

| Member | What it does |
| :--- | :--- |
| `backend` | the session's backend; setting it opens a new session |
| `cols`, `rows` attributes | a fixed grid size; without them the grid fits the element and soft-wrapped lines reflow on resize |
| `ready` | a promise that resolves once the terminal is mounted and the session is open |
| `resize(cols, rows)`, `fit()` | set a fixed size, or go back to fitting the element |
| `send(data)`, `write(data)`, `redraw(data)` | type into the backend, write to the screen, or replay history without answering terminal queries |
| `signal(name)` | send `SIGINT`, `SIGTSTP`, `SIGQUIT` or `SIGHUP` |
| `readText()` | the scrollback and screen as text (4 MB of cells, about 3,500 lines at 80 columns) |
| `focus()` | focus the terminal |

It fires `ready`, `resize`, `exit`, `title`, `bell` and `error` events, answers colour-scheme queries so command-line tools can tell light from dark, and renders in light DOM, so it works inside any page or shadow root.

Theme it with custom properties on the element or any ancestor:

| Property | Default |
| :--- | :--- |
| `--slicc-terminal-background`, `-foreground`, `-cursor` | `#1d1d1d`, `#d4d4d4`, `#aeafad` |
| `--slicc-terminal-color-0` … `-15` | wterm's palette |
| `--slicc-terminal-font-family` | `"Source Code Pro", Menlo, Consolas, "DejaVu Sans Mono", monospace` |
| `--slicc-terminal-font-size`, `-line-height`, `-padding` | `14px`, `1.2`, `8px` |
| `--slicc-terminal-height`, `-border-radius` | `360px` (ignored with `rows`), `4px` |

`dist/slicc-terminal.js` loads `ghostty-vt.wasm` from next to itself; set `SliccTerminal.wasmUrl` before the first terminal connects to load it from elsewhere.

### The app

On the dummy model, straight in a page, loading `dist/` by URL:

```html
<slicc-app></slicc-app>
<script type="module">
  import { createDummyModel } from './node_modules/@ai-ecoverse/slicc-spectrum/dist/slicc-dummy.js';
  import './node_modules/@ai-ecoverse/slicc-spectrum/dist/slicc-ui.js';

  document.querySelector('slicc-app').model = createDummyModel({ storage: localStorage });
</script>
```

On the kernel model, with only files and terminals:

```js
import { createKernel } from '@ai-ecoverse/slicc-kernel';
import { createKernelModel } from '@ai-ecoverse/slicc-spectrum/kernel';
import { surfaces } from '@ai-ecoverse/slicc-spectrum/ui';

const root = await navigator.storage.getDirectory();
const kernel = await createKernel({ root });
const app = document.querySelector('slicc-app');
app.surfaces = surfaces.filter((item) => item.id === 'files' || item.id === 'terminal');
app.model = createKernelModel({ kernel, root, storage: localStorage, files: { skip: ['/node_modules'] } });
```

To embed it for real, give `<slicc-app>` a `SliccModel` whose ports talk to your backends.
Every optional port can be left out, and the panel, button or section that needs it then doesn't show.
Ports can be mixed, real for some sections and dummy or idle for others, for example `{ ...createDummyModel(), files: new KernelFiles(root) }`.

| `<slicc-app>` property | What it does |
| :--- | :--- |
| `model` | the `SliccModel`; set a new one to switch in place |
| `surfaces` | the panels the app offers (default: all, exported as `surfaces`), each with a home side and, optionally, which screen classes open it at first |
| `storage`, `layoutKey` | where the dock layout is saved (default `localStorage`), one layout per screen class |
| `variableFont`, `fontBase` | where Adobe Clean comes from (see Fonts) |
| `panels` | the `Panels` controller: `list`, `find`, `open`, `focus`, `close`, `move` and `reset` |

The layout follows the app's width, reflected as its `screen` attribute: `phone` (under 640 px) has one column and a bottom bar, `tablet` (under 1200 px) two columns, `desktop` three. When the width crosses into another class, the panel you were on stays in view, if the new layout has room for it. Under 880 px the top bar shows its network and tab states and the View menu as icons, and shortens a long tray name.
Elements you put in the app with `slot="status"` show in the header as compact status items.
Files and diffs open next to the chat on a desktop, and in the chat's column on a tablet; any panel can ask for one with an `open-file` or `open-diff` event (`{ path }`), or call `app.open('file' | 'diff', path)`.

### What's in it

- **Agents and chat:** cones and their scoops, one chat tab per conversation, streaming replies with their tool runs, decision cards for permission requests and questions, link previews, inline sprinkles and dips the agent writes, and a composer with steering, queueing, attachments, `/` commands and `@` mentions.
- **Workspace:** files with git status and folder mounts, pending changes and diffs, folders to share with guests as a copy (once the host's `guestFolders.shares()` returns `true`), files from guests to accept or discard, terminals, what the agents' browser control is doing, memory, the live monitor and the Freezer of past conversations.
- **Setup:** settings with model providers, accounts and MCP servers, the vault's secrets, Install / Update (its Update all runs every offered component and package update, but never restarts, reloads, retries or installs betas), the network with linked devices, Tailscale and guests, who can work in their own folder without asking if you allow it, and Support.
- **Approvals:** dialogs for sudo, guest, tray, secret, click, capture and extension requests, and an Approvals panel with their history.

### Keyboard

| Keys | Where | What |
| :--- | :--- | :--- |
| <kbd>Alt</kbd>+<kbd>1</kbd>… | anywhere | open and focus a panel |
| <kbd>F6</kbd>, <kbd>Shift</kbd>+<kbd>F6</kbd> | anywhere | move between panel groups |
| <kbd>Ctrl</kbd>+<kbd>]</kbd>, <kbd>Ctrl</kbd>+<kbd>[</kbd> | anywhere | move between tabs |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd> | anywhere | switch the theme |
| <kbd>Enter</kbd> | composer | send, or steer a running reply |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Enter</kbd> | composer | queue a follow-up |
| <kbd>Shift</kbd>+<kbd>Enter</kbd> | composer | add a line |
| <kbd>Tab</kbd> | composer | take the suggested follow-up |
| <kbd>↑</kbd>, <kbd>↓</kbd> | composer | walk this agent's history |
| <kbd>Esc</kbd> | composer | stop the reply |
| <kbd>Alt</kbd>+<kbd>M</kbd> (hold) | composer | dictate, with push to talk on |

### Dialogs

`confirm({ title, body, action, variant, cancel, trigger })` opens a modal confirmation inside the app and resolves `true` or `false`; `variant` is `destructive` (the default) for actions that lose data for good, or `confirmation` for ones you can take back.
`prompt({ title, label, action, value, trigger, submit })` asks for one line of text and resolves it, or `null`; with `submit`, the dialog stays open and shows the error if it throws.

```js
import { confirm } from './dist/slicc-ui.js';

if (await confirm({ title: 'Delete harbor?', body: 'Its scoops and messages are deleted. You can’t undo this.', action: 'Delete' })) remove();
```

### The `panel` command

`panelCommand(app, argv, caller)` runs `panel` for an agent or a terminal, so the agent can arrange the UI, and returns `{ stdout, stderr, code }`.

| Command | What it does |
| :--- | :--- |
| `panel list [--json]` | the panels the caller can reach, open or not |
| `panel open <id> [place] [--section <name>]` | show a panel without moving focus |
| `panel focus <id> [place] [--section <name>]` | show it and focus it |
| `panel close <id>`, `panel move <id> <place>`, `panel reset` | close, move, or go back to the default layout |

Ids are surface ids (`files`, `changes`, `terminal`, `settings`, …), `chat:<agent>`, `terminal:<id>`, `sprinkle:<id>`, `file:<path>` and `diff:<path>`; a place is `left`, `center`, `right`, or `--left`, `--right`, `--above`, `--below` or `--within <id>`.
Exit codes: 0 done, 1 no such panel, 2 usage, 5 refused.
It never closes a terminal or the last chat, a follower can only list, and an agent can't reopen a panel the user just closed or take focus while the user is typing.

## The test page and the dummy

`npm start` builds `dist/` and serves the test page on port 8080: the terminal at `/`, the app on the dummy at `/ui/`, on the kernel at `/kernel-ui/`, and a guest's chat at `/guest/`.
Every `createDummyModel` option is also a query parameter on `/ui/`, so `createDummyModel({ approvals: 'level-3' })` is `/ui/?approvals=level-3`.

| Parameter | What it does |
| :--- | :--- |
| `delay` | the dummy's tick in ms (default 30); `delay=0` for screenshots |
| `color` | `light`, `dark` or `system` |
| `fonts`, `vf` | load Adobe Clean, or the variable face, from elsewhere; an empty `vf=` turns the variable face off |
| `without` | surface ids to leave out, comma-separated |
| `agent` | `starting`, `waiting` or `disconnected`: no agent yet |
| `follow`, `readonly` | a follower page (`watch`, `control`, `full`, `reconnecting`, …), or a watch-only agent (`readonly=version`) |
| `approvals`, `asks` | waiting requests: sudo by verdict level, guests, tray, click, capture, extension, and `history` for the Approvals panel |
| `vault`, `accounts`, `providers`, `login`, `mcp` | secrets, accounts, model providers, sign-ins and MCP servers |
| `network`, `links`, `tailnet`, `leaders`, `guests` | the Network panel's sections |
| `guest-files` | files a guest made: `on`, `place`, `copies`, `linked`, `blocked`, `kept`, `many`, `refused`, `changing`, `hidden` and more |
| `updates`, `packages`, `beta` | Install / Update |

The dummy has more scenarios than this table; their names and fixtures are in [`src/dummy/`](src/dummy/).
Its cones are a tour: `kitchen-sink` shows every kind of message, tool run and lick in one conversation, and its replies are scripted by keyword (try "dip", "deploy" or "debug").
All fixture text is invented; the only real content is SLICC's own sprinkles, copied into `src/dummy/sprinkles/`.

## What you can rely on

- **Untrusted content stays inert.** Agent, guest and web text never reaches the page as HTML, and labels that look like they carry a secret (a token, a key, a signed URL) are cut before they show.
- **Sprinkles and dips are sandboxed.** They run in sandboxed frames with an opaque origin, so they can't reach the app, the vault or each other. A dip the agent writes can only send something back after a click or key press in that dip. A web page a sprinkle shows opens beside it, in its own origin, and only annotations pass between them.
- **Approvals ask carefully.** A request's buttons stay disabled until you have seen the whole command, and a click in the half second after the buttons change doesn't count, so a double-click can't answer the next request. Always allow is offered only where the policy allows it, never for an extension; an extension is approved for its exact files and hash, and any change asks again.
- **Secret values never pass through the UI.** Values are typed in the vault's own frame, or handed straight to the vault and cleared, and consent to reveal a secret is given there too.
- **Link previews stay private.** The agent fetches previews through its own network route, never for private or local addresses, URLs with credentials, sign-in pages or URLs that look like they carry a token; their images load only from `https:`, `blob:` or `data:` URLs, without a referrer, and `linkPreviews: false` turns them off.
- **Guests and followers get only what they're given.** A guest chats with one shared cone, and what they send goes through the review the owner chose when inviting them. A follower without Control, or a watch-only page, can watch but can't send, change files, answer requests or run sprinkle actions.
- **Embedders can test on stable hooks.** `data-id`, `data-action`, `data-surface` and `slot="status"` don't get renamed, and `SliccModel`'s types in `src/model/` only grow, so an adapter written for an older version keeps working.

## How it fits with the other repos

| Topic | Repository |
| :--- | :--- |
| Booting SLICC 7 and wiring the ports | [slicc-bios](https://github.com/ai-ecoverse/slicc-bios#ui) |
| The agent behind chat, sprinkles, changes, memory and approvals | [slicc-agent](https://github.com/ai-ecoverse/slicc-agent#use) |
| Files, terminals and processes | [slicc-kernel](https://github.com/ai-ecoverse/slicc-kernel#api) |
| Secrets, and the vault's button and value frames | [slicc-vault](https://github.com/ai-ecoverse/slicc-vault#types-for-bios-and-spectrum) |
| Browser control | [slicc-cdp](https://github.com/ai-ecoverse/slicc-cdp#use), [slicc-extension](https://github.com/ai-ecoverse/slicc-extension#seven--chrome-debugger) |
| Page frames for sprinkles (`<slicc-framebuster>`) | [slicc-webcomponents](https://github.com/ai-ecoverse/slicc-webcomponents#slicc-framebuster) |
| The CLI, linked devices and following | [slicc-cli](https://github.com/ai-ecoverse/slicc-cli#install) |
| Lint, hooks, CI and the test harness | [slicc-shared-web](https://github.com/ai-ecoverse/slicc-shared-web#pipeline) |

## Development

```sh
npm install
npm start
npm run lint
npm run test:file -- test/integration/ui.test.mjs
```

The integration tests in [`test/integration/`](test/integration/) are the specification: they drive the built `dist/` in Chrome over raw CDP, through the [harness from slicc-shared-web](https://github.com/ai-ecoverse/slicc-shared-web#integration-test-harness), and every behaviour change comes with one.
Run only the files you touch locally with `npm run test:file`; the full `npm test` starts a Chrome per file and is for CI.
Unit tests are written fresh for each change in the gitignored `test/unit/` and never committed; the pre-commit hook fails unless the changed lines in `src/` are fully covered, which needs [uv](https://docs.astral.sh/uv/).
Repository rules are in [AGENTS.md](AGENTS.md).

[CI](.github/workflows/ci.yml) runs lint on every event, the integration tests in four shards on pull requests and in the merge queue, and a Claude and a Codex review on every push to a pull request, with review browsers showing the base and the head side by side. semantic-release publishes from main.

## License

Apache-2.0
