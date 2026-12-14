# slicc-spectrum

SLICC's user interface as web components: a terminal, `<slicc-terminal>`, and the whole app shell, `<slicc-app>`, built with Lit on [Spectrum 2](https://spectrum.adobe.com/) ([Spectrum Web Components](https://opensource.adobe.com/spectrum-web-components/)) and [dockview](https://dockview.dev/).

The UI never talks to the kernel, the agent or the browser itself.
It renders a typed model, `SliccModel` in [`src/model/types.ts`](src/model/types.ts), with one port per backend: agents and chat, files, terminals, browser, settings, vault, approvals, network and more.
A host fills those ports, and the same UI runs wherever SLICC runs:

- [slicc-bios](https://github.com/ai-ecoverse/slicc-bios#ui) is the main embedder: it boots SLICC 7 in the browser and wires every port to the real system.
- A dummy model (`/dummy`) streams invented replies and tool calls with timers, for design work, screenshots and tests.
- A kernel model (`/kernel`) backs files and terminals with [slicc-kernel](https://github.com/ai-ecoverse/slicc-kernel#api) alone, for pages without an agent.

## Install

```sh
npm install @ai-ecoverse/slicc-spectrum
```

| Import | What it is |
| :--- | :--- |
| `@ai-ecoverse/slicc-spectrum` | `<slicc-terminal>` and `kernelBackend` |
| `@ai-ecoverse/slicc-spectrum/ui` | `<slicc-app>` and every panel, plus `confirm`, `panelCommand` and `surfaces` |
| `@ai-ecoverse/slicc-spectrum/dummy` | `createDummyModel`, `createGuestModel` and their fixtures |
| `@ai-ecoverse/slicc-spectrum/kernel` | `createKernelModel` and the kernel-backed ports |
| `@ai-ecoverse/slicc-spectrum/swc.css` | the Spectrum stylesheet, for a page that puts UI elements straight into the document |

`dist/` is plain ESM with no bare imports and no CDN, so it can be served as static files, also from OPFS through the slicc-bios service worker.
Fonts are the one exception: Adobe Clean can't ship in a public package, so the host provides it (see [Fonts](#fonts)).
Node 24 or later is needed to build.

## Use

A terminal on slicc-kernel, in a module that a bundler or an import map resolves:

```js
import { createKernel } from '@ai-ecoverse/slicc-kernel';
import { kernelBackend } from '@ai-ecoverse/slicc-spectrum';

const kernel = await createKernel({ root: await navigator.storage.getDirectory() });
const terminal = document.querySelector('slicc-terminal');
terminal.backend = kernelBackend(kernel, { cwd: '/home' });
await terminal.ready;
terminal.focus();
```

The app on the dummy model, straight in a page, loading `dist/` by URL:

```html
<slicc-app></slicc-app>
<script type="module">
  import { createDummyModel } from './node_modules/@ai-ecoverse/slicc-spectrum/dist/slicc-dummy.js';
  import './node_modules/@ai-ecoverse/slicc-spectrum/dist/slicc-ui.js';

  document.querySelector('slicc-app').model = createDummyModel({ storage: localStorage });
</script>
```

To embed it for real, give `<slicc-app>` a `SliccModel` whose ports talk to your backends, and pass the `surfaces` you offer.
Every optional port can be left out: its panel, button or section then doesn't show.
Ports can be mixed, real for some sections and dummy for others, for example `{ ...createDummyModel(), files: new KernelFiles(root) }`.

## What you get

- **Agents and chat:** cones and scoops, streaming replies with tool runs, decision cards for permission requests and questions, link previews, and a composer with steering, queueing, attachments, `/` commands and `@` mentions.
- **Workspace panels:** files with git status, pending changes and diffs, terminals, the agents' browser, memory, the live monitor, the Freezer, sprinkles and dips, Install / Update, network and linked devices, and Support.
- **Safety surfaces:** approval dialogs for sudo, guests, extensions, secrets and capture; the vault's secrets; guest and follower pages that can only watch what they may not change.
- **Layout:** a dock that adapts to phone, tablet and desktop and keeps each layout, with keyboard navigation, and a `panel` command so agents can arrange it.

## Where things live

| Topic | Repository |
| :--- | :--- |
| Booting SLICC 7 and wiring the ports | [slicc-bios](https://github.com/ai-ecoverse/slicc-bios#ui) |
| The agent behind the `agent`, `sprinkles`, `changes` and `memory` ports | [slicc-agent](https://github.com/ai-ecoverse/slicc-agent#in-slicc-spectrum) |
| Files, terminals and processes | [slicc-kernel](https://github.com/ai-ecoverse/slicc-kernel#api) |
| Secrets, the vault's button and value frames | [slicc-vault](https://github.com/ai-ecoverse/slicc-vault#types-for-bios-and-spectrum) |
| Browser control | [slicc-cdp](https://github.com/ai-ecoverse/slicc-cdp#use), [slicc-extension](https://github.com/ai-ecoverse/slicc-extension#seven--chrome-debugger) |
| Page frames for sprinkles (`<slicc-framebuster>`) | [slicc-webcomponents](https://github.com/ai-ecoverse/slicc-webcomponents#slicc-framebuster) |
| The CLI, linked devices and following | [slicc-cli](https://github.com/ai-ecoverse/slicc-cli#install) |
| Lint, hooks, CI and the test harness | [slicc-shared-web](https://github.com/ai-ecoverse/slicc-shared-web#pipeline) |

## Develop

```sh
npm install
npm start
npm run lint
npm run test:file -- test/integration/ui.test.mjs
```

`npm start` serves the test page on port 8080: the terminal at `/`, the app on the dummy at `/ui/` and on the kernel at `/kernel-ui/`.
Query parameters pick dummy scenarios, such as `?color=dark`, `?delay=0` or `?approvals=level-3` (see [Model](#model)).
Run single integration files locally; the full `npm test` starts a Chrome per file and is for CI.
Repository rules are in [AGENTS.md](AGENTS.md), and the toolchain in [Development](#development).

---

## Reference

Everything below is the contract.
CI's reviewers check every change against it, embedders such as slicc-bios test on its hooks (`data-id`, `data-action`, `data-surface` and `slot="status"`), and changes to `src/model/` types are additive only.
A change to behaviour updates its section here.

`<slicc-terminal>` is a terminal on [wterm](https://github.com/vercel-labs/wterm) (`@wterm/dom` on the Ghostty VT core, `@wterm/ghostty`) that talks to a backend through the small interface below.
It is a standards custom element with no framework and no shadow root, so it can move to a shared web-components repo unchanged.

### Element

#### `backend`

A `TerminalBackend`.
Setting it closes the current session and opens a new one.

#### `cols`, `rows` attributes

Fixed grid size.
Without either, the grid fits the element and follows its size.
On a width change, soft-wrapped lines reflow, on screen and in the scrollback, with their colours and attributes; lines that ended in a newline stay as they are.

#### `ready`

Promise that resolves with the element once wterm has mounted and the session is open, and rejects if either fails.
Setting `backend` or removing the element replaces it with a fresh promise, and anyone still waiting on the old one gets the new outcome.

#### `cols`, `rows` properties

Current grid size.

#### `resize(cols, rows)`

Sets both attributes and resizes once.

#### `fit()`

Removes both attributes and fits the grid to the element.

#### `send(data)`

Sends a string or bytes to the backend, as if typed.

#### `write(data)`

Writes a string or bytes to the screen without involving the backend.

#### `redraw(data)`

Writes a string or bytes to the screen only, without answering any terminal query in it (for replaying history).

#### `signal(name)`

Sends `SIGINT`, `SIGTSTP`, `SIGQUIT` or `SIGHUP` to the backend.

#### `readText()`

Resolves with the text of the scrollback and the screen, soft-wrapped lines joined.
The scrollback keeps 4 MB of cells, about 3,500 lines at 80 columns and 1,200 at 200.

#### `focus()`

Focuses the terminal input.

Events, all `CustomEvent`s with the payload in `detail`: `ready` `{cols, rows}`, `resize` `{cols, rows}`, `exit` `{status}`, `title` `{title}`, `bell` `{count}`, `error` `{error}`.

It answers OSC 10 and OSC 11 colour queries (`ESC ] 10 ; ? ST`, `ESC ] 11 ; ? ST`) with the foreground and background it shows at that moment, as `rgb:rrrr/gggg/bbbb`, so command-line tools can tell light from dark and follow a theme switch; the answer reaches the backend before replies to anything later in the output.
A `CSI ? 996 n` query gets one reply for the theme it shows, `CSI ? 997 ; 1 n` in dark or `CSI ? 997 ; 2 n` in light, also with mode 2031 on after a theme switch.

Removing the element closes the session and destroys the screen; adding it again mounts a fresh screen and opens a new session on the same backend.

### Backend interface

```ts
interface TerminalBackend {
  open(sink: TerminalSink, size: { cols: number; rows: number }): TerminalSession | Promise<TerminalSession>;
}

interface TerminalSink {
  output(data: Uint8Array): void;
  exit(status: number): void;
}

interface TerminalSession {
  write(data: Uint8Array): void;
  resize(cols: number, rows: number): void;
  signal?(name: 'SIGINT' | 'SIGTSTP' | 'SIGQUIT' | 'SIGHUP'): void;
  close(): void;
}
```

Keystrokes reach `write` as the bytes a terminal sends: UTF-8 text, `\r` for Enter, `0x03` for Ctrl+C, escape sequences for arrows and function keys, and bracketed paste when the application turned it on.
Pasted `\r\n` and `\n` are sent as `\r`, as xterm.js does, in plain and bracketed paste.
The backend's line discipline turns `0x03`, `0x1a` and `0x1c` into signals, as a real pty does.
`signal()` is optional: without it, `terminal.signal()` writes the matching control byte instead, and `SIGHUP` is dropped.
Output may arrive in chunks of any size, split anywhere, including inside UTF-8 and escape sequences.
While `open()` is pending, input (keystrokes, `send()` and wterm's automatic replies) is buffered and written in order once the session opens; if that open fails or is superseded, the buffer is dropped.

#### slicc-kernel

`kernelBackend(kernel, { argv, cwd, user, env })` adapts slicc-kernel's terminal API to the interface above.
`argv` defaults to `['bash', '-i']`.
`user` (a name or uid, slicc-kernel 1.44 and later) is who the session runs as; without it the kernel runs it as `root`, with `HOME=/root`.
It is typed structurally, so this package doesn't depend on slicc-kernel.
If the session fails, its error message is printed and `exit` reports status 1.

### Theming

The element sets wterm's `--term-*` variables from its own custom properties, so you can set them on the element or any ancestor.

| Property | Default |
| :--- | :--- |
| `--slicc-terminal-background` | `#1d1d1d` |
| `--slicc-terminal-foreground` | `#d4d4d4` |
| `--slicc-terminal-cursor` | `#aeafad` |
| `--slicc-terminal-color-0` … `--slicc-terminal-color-15` | wterm's palette |
| `--slicc-terminal-font-family` | `"Source Code Pro", Menlo, Consolas, "DejaVu Sans Mono", monospace` |
| `--slicc-terminal-font-size` | `14px` |
| `--slicc-terminal-line-height` | `1.2` |
| `--slicc-terminal-padding` | `8px` |
| `--slicc-terminal-height` | `360px` (ignored when `rows` is set) |
| `--slicc-terminal-border-radius` | `4px` |

The stylesheet (wterm's plus the theme) is constructed once per document and adopted into the document or shadow root the element is connected to, iframes it is moved into included.

### Distribution

`npm run build` writes `dist/slicc-terminal.js` (one ESM bundle with no bare imports), its source map and `dist/ghostty-vt.wasm` (Ghostty's VT core, about 580 kB).
The bundle loads the WASM with `new URL('./ghostty-vt.wasm', import.meta.url)`, so `dist/` works from any path, OPFS through the slicc-bios service worker included; it is fetched once per page and compiled once per URL (streaming when served as `application/wasm`), and each terminal gets its own instance.
wterm's base64-inlined copy of its built-in WASM is left out of the bundle.
Set `SliccTerminal.wasmUrl` before the first element connects to load it from elsewhere.
TypeScript declarations go to `dist/types/`, which the package's `types` export points at.
`dist/swc.css` (`@ai-ecoverse/slicc-spectrum/swc.css`) is the pinned `@adobe/spectrum-wc` stylesheet with its tokens inlined, one file with no `@import`.
A page that puts a UI element straight into the document, such as a guest's page, links it and wraps the element in `<div class="swc-theme swc-theme--sizeM swc-theme--light">` and `<sp-theme system="spectrum-two">`, as `test/integration/page/guest/` does.

### wterm notes

What the element works around in wterm:

- The built-in Zig core doesn't reflow, keeps no soft-wrap flags and maps 24-bit colours to the 256 palette, so the element runs on `@wterm/ghostty`, which reflows, keeps wrap flags in the scrollback and renders 24-bit and 256 colours exactly (xterm's 0/95/135/175/215/255 cube).
- Ghostty resolves palette colours 0–15 to RGB inside the WASM, which would stop `--term-color-N` (and `--slicc-terminal-color-N`) from applying.
  The element gives the core 16 marker colours (`#51cc00` … `#51cc0f`) and maps cells in those colours back to palette indexes, so the CSS variables theme them and follow a theme switch, in the scrollback too; text drawn in exactly one of those 24-bit colours shows in the theme's palette colour.
  When `WTerm` reads the CSS variables and calls `setThemeColors` (on init and on OSC 10/11), the element keeps the marker palette and passes on its options, so `quiet` keeps a scheme query from also getting a mode 2031 report.
  It suspends wterm's background canvas, so palette and 256-colour backgrounds stay on the spans.
- Ghostty answers OSC 10 and 11 itself, with the colours it was loaded with; the element drops those replies and answers from the theme it shows.
- Ghostty's `scrollbackLimit` is in bytes, allocated in pages, so how many lines it keeps depends on the width; the element asks for 4 MB.
- `WTerm.destroy()` doesn't dispose a core passed in as `core`; the element does.
- wterm sends pasted `\n` unchanged; the element turns it into `\r`, as xterm.js does.
- `@wterm/core` always ships its WASM inlined as base64 behind a dynamic import; a build without it, or an entry point that takes a URL, would save the bundler plugin.
- wterm focuses its input when it finishes mounting; `<slicc-terminals>` hands focus back unless the terminal was focused on purpose.
- wterm reads focus and selection from `ownerDocument`, so selection and copy don't work inside a shadow root wterm owns.
  That's why the element renders in light DOM; it still works inside someone else's shadow root.

### UI

`dist/slicc-ui.js` is SLICC's app shell on Spectrum 2, in light and dark.
Inside `<slicc-app>` the Gen2 theme classes (`swc-theme swc-theme--sizeM swc-theme--light|dark`) and `--swc-*` tokens of [`@adobe/spectrum-wc`](https://www.npmjs.com/package/@adobe/spectrum-wc) apply, and icons are Spectrum 2 workflow icons from `@adobe/spectrum-wc-icons`.
Components Gen2 doesn't ship yet stay on Spectrum Web Components 1.12 inside a scoped `<sp-theme system="spectrum-two">`.
Static black and white content uses `--swc-static-black-text-color` and `--swc-static-white-text-color`.
It runs against a typed model, never against the kernel, the agent or the browser directly: `dist/slicc-dummy.js` is a dummy that streams replies and tool calls with timers, and `dist/slicc-kernel-model.js` a real one for files and terminals (see [Kernel model](#kernel-model)).

`npm start` serves it at `/ui/`; `?fonts=<url>` loads Adobe Clean from another folder, `?vf=<url>` Adobe Clean Spectrum VF from another file, and an empty `?vf=` turns it off (see [Fonts](#fonts)).

#### Layouts and rails

The layout follows the width of `<slicc-app>`, reflected as its `screen` attribute: `phone` (under 640 px) has one column, `tablet` (under 1200 px) two, `desktop` three.
Each screen class starts with few panels open and saves its own layout (`slicc-ui.layout.v2.<screen>`).
Every surface has a home side: left, center or right.
Every panel has an icon in the left or right rail (on a phone, one bar at the bottom with the rest in its More menu), except a surface with `rail: false`, such as Support, which opens from its header button and View.
The icon stays while its panel is open, and shows selected while it is visible (`.selected`, `data-visible`, labelled "{Title}, shown").
One click puts a closed panel back on its side, next to its neighbours, or brings an open one to the front.
A touch or pen tap on a rail button closes its tooltip (a Gen2 `swc-tooltip` ignores focus that comes in the same task as `pointerdown`, and a tap focuses a task later).
Each thread, a cone's or a scoop's conversation, opens in its own chat panel (`chat:<agent id>`), as a tab in the chats' group.
Selecting a thread opens or reveals its tab, activating a chat tab selects its thread, and a thread's chat closes when the thread goes away (frozen or deleted).
A chat tab whose thread isn't listed stays where it is, disconnected (see `<slicc-chat>`), so a reload that brings the agent up after the layout, with or without a `starting()` line and with threads arriving at once or one by one, keeps tabs and groups in place, and each connects once its thread is listed.
A chat tab closes by itself when its thread, listed before on the same agent port, goes while the port still lists another thread, and when its thread was never listed once the port has settled: `ready()` resolved, at least one thread listed and no `starting()` line.
So a saved tab of a thread frozen or deleted while the page was closed, or on another device, closes instead of staying disconnected; `ready()` should resolve only once the port lists every thread it has.

`surfaces` on `<slicc-app>` (default: every surface, exported as `surfaces`) is what the app offers: the panels it can open, the View menu, the rails and `Alt+1…9`.
A saved layout with a panel it doesn't offer is dropped for the default.
An embedder can pass a subset with its own `open` per screen class.
The agent picker and the tray show only when `chat` is offered, the update status only with `updates`, the network indicator only with `network` and a `network` port, the settings button only with `settings`, the Approvals panel (`approvals`, right, closed by default) only when the `approvals` port has `history`, and the Support panel (`support`, right, closed by default, a header button instead of a rail icon) only with a `support` port.
Elements with `slot="status"` show in the header as compact single-line items before the update status, cut with an ellipsis when long; a `hidden` one takes no space, and on a phone they are hidden.
There are no strips under the header.

#### Fonts

Text is Adobe Clean Spectrum VF, falling back to Adobe Clean, and code is Spectrum's Source Code Pro.
Source Code Pro (OFL) is in `dist/fonts/`, same origin; neither Adobe Clean can ship in a public package.
`<slicc-app>` registers the variable face (`adobe-clean-spectrum-vf`, weights 100–900) from `variableFont`, a woff2 URL that defaults to the Adobe Fonts file React Spectrum S2 uses; a host can point it at its own copy, or set it to `null` to leave it out.
The legacy faces come from `fontBase` (`AdobeClean-{Regular,Medium,Bold,ExtraBold}.otf`, default `/fonts/` on the current origin); every `*.sliccy.ai` host passes it through to v6, and `npm start` proxies it from `seven.sliccy.ai`.
The sans stack (`--swc-sans-font-family-stack`, also used by the 1.12 components) is the variable face, then Adobe Clean, then the system stack, so text falls back face by face wherever a file doesn't load.
`?delay=` sets the dummy's tick in milliseconds (default 30) and `?color=light|dark|system` the theme.

#### Elements

##### `<slicc-app>`

The shell: a header with the agent picker, the picked cone's toolbar dips (see Toolbar dips), status items, the update status, the network indicator, the tray, the View menu, the Support button, the settings button and the theme switch; rails; and a `<slicc-dock>`.
It saves the dock layout per screen class to `storage` (default `localStorage`) under `layoutKey`.
The dock builds new panel content whenever it lays panels out again (a switch between screen classes, or a layout reset), so what the user opens in a panel (sections, cones, rows, folders, disclosures) lives outside the element, per model and panel (`view-state.ts`, in memory only): a rebuilt panel shows it again, and a click on the outgoing panel while the new one mounts reaches the new one.
Files keeps its selected row, its keyboard focus target (without taking focus) and its scroll the same way; Agents, Memory, Changes, Monitor, the Browser tab cards, Freezer and Settings keep their scroll, and the chat log its own.
The scroll comes back once the list has laid out, anchored on the selected row when it was in view and otherwise on the first row in view, at the same distance from the top, so a narrower phone layout keeps those rows in view; a list scrolled to its end comes back at its end, and Files restores its scroll even when the tree scrolls its focused row into view.
After that, a resize or new content keeps the anchored row in place; these lists set `overflow-anchor: none`, since they anchor themselves.
When the app switches models in place, each panel shows the state it keeps for the new model.
While connected it sets `overscroll-behavior: none !important` on the page's `html` and `body`, so only scroll areas inside panels rubber-band.
It sets the page's `color-scheme` to its resolved theme and, when the page has a `theme-color` meta per `prefers-color-scheme`, gives each the content of the one for that theme, so the page and an installed app's title bar follow the app's setting rather than the OS; when the last app on the page is removed, the page's own values come back.
With a `follow` port, the header shows a `<slicc-follow>` chip, and while the follower connects, waits to be allowed, is unlinked or fails, a `<slicc-follow page>` (`.alone[data-follow]` with the page kind) takes the place of the panels; without Terminal access the terminal surface and New terminal aren't offered, and open terminals close when it's taken away.
It offers its `surfaces` (View, More, the rails and, on a phone, the bottom bar), except the Network panel when the model has neither a `network` nor a `guests` port, and the terminal while terminals aren't allowed; rebinding to a model without either port closes Network.
When it starts while the agent port's `starting()` has a line and its layout has no chat, it opens the chat with no agent (the `chat` panel, as `show('chat')` does); once an agent is active, that agent's chat takes the `chat` panel's place in the dock, focused if focus was in it, and the `chat` panel closes, also when a saved layout brings it back.

**Header on small screens.** On phones the update status and the tray connection show only their status light (the tray's budget is hidden) and the network indicator a cloud icon, with the text in their labels and tooltips; the agent picker keeps room for the cone's name, cut with an ellipsis, and the bottom rail scrolls when needed.
On tablets the agent picker gives up room before the View menu, so the header keeps the View menu and its last button in view from 640 to 1199 px, the tray's chips stay on one line each, the budget chip leaves out its window and a tray that isn't live shows only its state.
The update status comes first, so progress and failures stay reachable on narrow screens.
While a row has `beta`, the update status shows a notice **Beta** badge (`[data-updates] [data-beta]`) after its light, or alone when nothing else applies, at every size; its tooltip and label add "{label} runs beta {version}, not certified", without the label's folder ("Agent runs beta 6.13.5, not certified").

##### `<slicc-dock>`

Generic.
[dockview-core](https://dockview.dev/) 8 with a theme mapped to Spectrum tokens, in its own shadow root.
Panels come from `factories` (`name → (params) => HTMLElement`).
`open`, `close`, `has`, `content`, `focusPanel`, `cycleGroup`, `cycleTab`, `toJSON`, `restore`, `clear`, and the full `api`.
Tabs have a context menu (close, close others, float, maximize).
Events: `layout-change`, `active-panel-change`, `panel-close`.

##### `<slicc-agents>`

A tree (`role="tree"`) of cones with their scoops under them.
A cone with scoops has a quiet disclosure chevron (`data-action="toggle-cone"`, `swc-icon-chevron-right`, turned down when open, mirrored right to left), `aria-hidden` and out of the Tab order, since the row's `aria-expanded` carries the state; `aria-controls` names its scoop rows while they show, and nothing animates.
With no scoops anywhere the tree is flat (`ul[data-flat]`, no chevron column); with any scoop, every row keeps the chevron's column so names line up.
The chevron only expands and collapses; a click on the row, <kbd>Enter</kbd> or <kbd>Space</kbd> selects the agent and makes it active, which also expands its cone.
<kbd>→</kbd> expands a cone, then moves to its first scoop; <kbd>←</kbd> moves from a scoop to its cone, then collapses it; neither changes the active agent.
Several cones can be open at once, for every view of the panel on the same model; when the active agent changed since the panel last showed, its cone opens again on mount (so on a phone a tapped cone still shows its scoops), and a cone you closed stays closed.
When the active scoop's cone is collapsed, the cone row takes the Tab stop.
A row's first line starts with one leading mark (`.lead[data-lead]`), never two: an alert triangle in error, a hollow ring when waiting, else the unread count (`99+` from a hundred, at `--swc-font-size-50`, white on the accent fill), else a pulsing ringed disk when working (still under `prefers-reduced-motion`), or a dashed ring when thinking; an idle row keeps the slot empty.
Status dots are the medium status light size (`--swc-status-light-dot-size-medium`, 10 px), a working dot's ring stays within it, and the error triangle is the large size (12 px).
Then the name; from 80% the context fill sits in the top right corner, regular weight, in the notice or negative colour.
Every row has up to two lines of conversation title under the name, with no status word, so nothing moves when the status changes; the accessible name and tooltip give the status and the exact unread count.
A cone with scoops has a ribbon line: one segment per scoop, coloured by status at 3:1 or more on every row background, then the scoops in words naming only the busy ones, "2 scoops · 1 waiting" ("2 scoops" when all are idle), and an `aria-description` summing every status, "2 scoops: 1 working, 1 idle".
Rows without scoops or errors have no empty ribbon or error line, and a hidden drop or delete button adds no height, so every row is the same height.
The drop or delete button has its own column on the right edge, under the context fill, so the title ellipsizes before it and the focus ring stays whole; it shows on hover, on keyboard focus of the row, when <kbd>Tab</kbd> from the selected row reaches it, and always on touch, and hides once a pointer that clicked it leaves.
The selected row has an accent bar on its inline-start edge.
Under forced colors the marks keep their shapes in `CanvasText` (an idle row has none), and segments, unread circle and selection bar use `CanvasText`, `Highlight` and `HighlightText`.
With no agents while the agent port's `starting()` returns a line, the panel says "The agent shows up here once it starts." (`[data-empty="starting"]`, subdued, after an indeterminate progress circle) and has no **New cone**, which otherwise sits at the bottom.
The conversation title also shows in the header's cone picker: `Agent.title`, else the first line of the first user message in `messages()`; without one, "Earlier messages" while `hasOlder` says there is more to load, "Untitled chat" when the cone has messages but none from the user, and "No messages yet" only when it has none.
When cones share a name, their accessible names and the Delete cone, Freezer and confirmation labels add the title, as in "Delete cone sliccy (Hello from Bedrock)".

##### `<slicc-chat>`

One thread's conversation (its `agent`, or the active agent if unset), by day.

**Dropping files.** Files dragged over the pane (not text, links or the dock's own drags) show Spectrum's drop zone over the whole pane (`swc-dropzone[data-surface=drop]`, dragged state: an accent border on an opaque accent-subtle fill) with an attach icon, "Drop files to attach" and "Images, text and other files up to 100 MB each join your next message. Folders can’t be attached.", where the size is the smallest limit that applies: 100 MB, or less when the agent port's `attachmentLimits()` sets one (8 MB for `{ file: 8 * 1024 * 1024 }`); a polite status (`[data-announce=drop]`) says "Drop to attach files to your message".
The zone stays while the drag crosses into the composer or another child, and goes 100 ms after it leaves the pane (`SliccChat.leaveAfter`), on drop and on <kbd>Esc</kbd>.
A drop anywhere on the pane attaches to the composer; with no composer (watch-only, frozen), on a guest seat, or while the composer waits to reconnect, there is no zone and the drag is still consumed (`dropEffect` `none`), so a drop never opens the file in the tab.

**Times.** A message's time shows only when it is at least two minutes newer than the last time shown, and always on the first one after a day separator; a hidden time stays for screen readers (`time.sr` with `datetime`, or `.sr` on licks and cards), and an empty meta row isn't rendered.

**User messages** carry attachments and a quiet timestamp (`time.when`, by that rule).
The reader's own carry no name or delivery tag, while `data-mode` and `data-delivered` say how they went; a message from another cone, a follower or a guest names its sender, and an agent's request carries its name and an Agent badge.
A message from another agent, an agent's request or a message `from` a cone (`origin` `agent`, or `from` without `origin` `follower` or `guest`) is `[data-remote]`: a subtle indigo bubble with a 🤖 pill on its bottom edge, `aria-hidden` since the byline names the sender; people, the reader included, never get it.

**Assistant messages** show the time by that rule, and the model only on the first reply and whenever it changes (`.meta .model`, with the usage as its tooltip; without a model the usage is the time's tooltip, and with neither the reply's own, `.reply[title]`); the turn always carries the usage as its `aria-description`, and the cone's name isn't repeated.
They render Markdown with tables, task lists, quotes, code and images, fenced code highlighted like the Files view, and each ` ```shtml ` block as a dip (`<slicc-dip>`), a ` ```shtml=composer ` one in the composer's place and a ` ```shtml=toolbar ` one in the top bar (see Composer dips and Toolbar dips); thinking; tool calls, as steps of the reply's response status (below); media galleries with images, video and audio; action cards for tools, pull requests and status; plans and checklists; inline diffs; question prompts (as decision cards); delegations; link previews; and errors.

**Error cards** are grey cards (`.error-card[role=alert]`, `data-id` on system errors) inset by a wide margin on each side (narrower under 480 px): a red alert icon, the title in bold, the detail subdued and the action on the right, or under the detail below 360 px, announced as "Error: " and the title.
An error with `action: 'login'` and an `account` (an `Account.id`) signs that account in: **Log in** calls `settings.connect(account)` synchronously in the click when the account is OAuth or needs no secret or fields, so a sign-in pop-up opens within the gesture, and otherwise, or when `accounts()` doesn't have it, opens Settings at its row.
The card follows the account's status (`data-login` `idle`, `signing-in` or `connected`): while `signing-in` or while `connect` is pending, **Log in** is pending and reads “Signing in…”, an OAuth account's detail reads “Continue in the sign-in window that opened.” and, after `SliccChat.closedAfter` (20 s, since a closed window can't be detected), “Closed the sign-in window? Cancel, then Log in again.”, with **Cancel** (`data-action="cancel-login"`) when the port has `cancel`.
Once `connected` the card is no longer an alert: a neutral info icon in the detail colour, no "Error: " prefix, the title “Signed in to {provider} again.”, the detail “Signed in. Retry to send it again.” (a polite status), and **Retry**, which sends the last prompt again only when clicked.
A rejected `connect` shows its message as negative help text (`[data-error=login]`), keeps **Log in** and adds a quiet **Open settings** (`data-action="settings"`) at that account; without an `account`, **Log in** opens Settings at Accounts; watch-only and guest seats keep their gating.
A content-filter stop offers **Drop the last turn**, which rewinds that turn and puts its prompt back into the composer; when the turns right before it failed too, it reads **Drop N failed turns** and rewinds to before the first, putting the latest prompt back.

**System messages** other than errors (compactions and notices, rewinds and model changes included) are full-width dividers with a line on each side, like the day: a compaction shows only its title, its `text` kept for screen readers, and one that lost messages (`state: 'fallback'`, by default "Compaction failed, transcript truncated", or `discarded`, "Context discarded") an alert icon in the negative colour; a notice shows its title and text on one line, `role="note"`; a divider that wraps keeps a short line on each side.

**Licks**, SLICC's events into a cone, on every channel, sit on the right (`.lick-turn`): a byline with the title and the time by the two-minute rule, then a dashed box (`.lick[data-id][data-channel]`) with the text and the count (×3, titled “Happened 3 times”), whose opened body sits under a rule inside the box.
Emoji pills on its bottom edge (`.reactions .reaction`, `aria-hidden`, each named by its `title`) give the channel (⏰ Schedule, 🪝 Webhook, ✨ Sprinkle, 💬 Cone message, …; an unknown channel falls back to 📎 Notice) and the outcome (👍 Allowed, 👎 Denied, also in the box's hidden text).
A lick with a body is a `details.lick` whose head (`summary.lick-head`, a quiet chevron that turns when open) toggles with a click, <kbd>Enter</kbd> or <kbd>Space</kbd>; clicking the body doesn't close it.
A lick's `severity` (`warn` or `error`) adds an alert icon to its byline, a coloured edge to its box and a spoken prefix.
Its optional `summary` (one plain line) replaces `text` in the box and wraps instead of being cut, and its optional `report` (a file path) adds **Open the report** (`data-action="open-report"`, firing `open-file` with the path) to the expanded lick, so a lick with only a `report` expands too.
A `sudo-run` lick (a sudo request the owner ran late with Run now, one at start and one at end) has the terminal icon (`swc-icon-code`) in its pill, the `warn` style when the agent sets `severity: 'warn'` on a non-zero exit, and, with its `approval` id while `<slicc-app>` offers the Approvals panel, **Show in Approvals** in its byline (`data-action="show-approval"`, `data-approval`), which opens that panel at the row.
The chat asks the app with a bubbling `offers-surface` event (`{ id, offered }`); a chat outside an app gets no link, the app refreshes its panel factories and re-renders its chats when `surfaces` changes, and a click asks again.
A `scoop-notify` lick never shows the agent's bracketed status line: a `text` of `[scoop … completed]`, `failed` or `stopped` (or `[@… completed]`) reads "Scoop {name} finished", "Scoop {name} failed" or "Scoop {name} stopped" (the name is its `title` without the bracketed role); failed or stopped take the `error` tone and a ❌ pill instead of ✅, named and announced as Scoop failed or Scoop stopped, and the body without that line renders as markdown (`.report .text`), headings stepped down to the chat's `####` size.

**Tool calls** are the steps of the reply's response status (`swc-response-status[slot=status]`, `data-id` the reply's), at the top of the reply: one `swc-response-status-step` per call (`id` `run-` and the call's id, `data-tool`, `data-status`, `data-kind`, and `data-id` the message the call came from), labelled with the agent's human `title` (without repeating the tool name), or with the tool name and raw title when the title still looks like a command or path; `active` while it runs, `complete` when done and `stopped` when it failed or was cancelled, which its label says (" · Failed", " · Cancelled").
The status keeps `data-action="open-cluster"` and each step `data-action="open-run"` with `data-target` the call's id: clicking the host from script opens it, and opening a step opens its status too.
A step whose call has anything to show labels itself with a button (`.run-toggle`, `aria-expanded`, `aria-controls`) that opens the call under the step's row, full column width, indented to the step's text, in its own region (`.run-detail#detail-` and the call's id, `role="listitem"`, `hidden` while closed, `data-target` the call's id) rather than Spectrum's 340 px description; the step carries `data-open` while open, and the region is named by the step's label (`aria-labelledby`, `label-` and the call's id).
The region shows the call on the step's grey panel, no inner box, a dashed rule between input and output: its input (a shell command after `$`), an edit's `diff` as a diff view, and its output, both kept on their lines and scrolling sideways.
ANSI styles show: bold, dim, italic, underline, inverse, and 16, 256 and truecolor foregrounds and backgrounds.
The 16 foregrounds come from `--slicc-terminal-color-0` to `-15` when an embedder sets them, else from the terminal panel's light tokens, which adapt in dark; the 16 backgrounds are Spectrum's subtle tints under the default text (black a solid grey under the lightest grey), so text keeps 4.5:1.
A 256 or truecolor background shows as a tint blended toward the card (12% in light, 25% in dark), or as a grey tint toward the card's text when it is too close to the card to see; a 256 or truecolor foreground keeps its hue but moves toward black or white until it has 4.5:1 on the card or its tint, and other text on such a tint takes the card's text colour under the same floor.
The card and text colours are read once for light and once for dark, so colours follow the theme through `light-dark()`; a chat outside the Spectrum theme shows the colours as sent and reads again only when it reconnects or the theme changes.
Dim subdues default text and turns a bright colour into its normal one; every other escape is stripped, a partial escape at the end of streamed output waits for the rest, the model still sees the raw bytes, and a copy gets the text without escapes.
Then come an `image`, such as a screenshot, and the `notes` (`{ severity, text }`, such as "Output truncated: 12 lines dropped") as lines under the output at the meta size (`li[data-note][data-severity]`): `error` with an alert icon, text and icon negative; `warn` with an alert icon in the notice colour; `info` with an info icon; both subdued.
Last is a wrapping result row (`.result`) and the time a joined call ran ("Ran at 16:12", `.ran`, by the two-minute rule): one subtle badge for the command's `exit` (`{ code, signal? }`, `swc-badge[data-exit][data-signal]`), positive "Exit 0", negative "Exit 5" or "Killed (SIGTERM)"; the failed `programs` inside it (`{ name, code, signal? }`) as neutral text after a notice alert icon, each `[data-program]`, such as "`wrangler` exited 1, `timeout` was killed (SIGTERM)"; and the optional subdued `meta` (`.tool-meta`), such as what ran, how long and the timeout.
A call with only an `exit` or `programs` still opens to show them; send exits there rather than as notes.

The status header is always one line.
While the reply streams or the agent works on the run it is `active`, with the running call's step label once one has arrived, else its human title (or the last call's), and that call's kind as its loader; each label stays at least a second before the next replaces it, so streamed arguments don't flicker; a reply without calls shows "Generating response" only until its first text or visible thinking.
Done, it stays `complete`, also when a call never left `running` (that step stays `active`): one call reads as its step label, else its human title, or the tool and raw title; more read as the model's label or, until there is one, a count of the two most common kinds and the rest, "3 commands, 1 read" or "5 commands, 4 agent steps and 9 more", led by any failures ("1 failed, 1 cancelled · "), so the header never cuts them off; a stopped reply leaves its label slot empty so Spectrum says so.
Every call of a reply is in its one status, above its text; a later reply with text starts a new run, while a standalone tool message or a reply with only tool calls, streaming or done, joins the run before it on the same day (hidden thinking and source links don't count as text), so a turn never collapses when its calls finish and past messages never move down.
The label for two or more calls comes from the agent port's optional `toolLabel(agentId, callIds)`, asked once per agent port, agent and set of calls once the run is done; a run that grows keeps its last label until the new one comes.
A step's label comes from the optional `stepLabel(agentId, callId)` (`<slicc-step-label>`), asked once per agent port, agent and call, only for a call that runs, the one call of a finished run and every call of a status the user opens; until it comes, and when it is `null`, the step reads as the call's streaming human title, and header and step row show the same label.
An agent port without `stepLabel` uses `toolLabel` for two or more calls, also while they run, and for a single call whose title still looks like a raw command.

**Secrets in labels.** A label never shows what may be a secret: after a sensitive key (`token`, `secret`, `password`, `api_key`, `Authorization` and the like) with `=`, `:` or a flag's space, at a word with a known secret prefix (`ghp_`, `sk-`, `AKIA`, `xoxb-`, `eyJ` and others), or, while the call runs, at a last word that could still grow into one, it ends in "…"; the step's description shows the call as sent.
A model label, for a step or a run, and a human title that may carry model text, is cut the same way, checked with format controls and other invisible characters removed and NFKC applied (so a zero-width space inside `token:` or fullwidth letters don't slip past; a cut label shows that cleaned form).
Format controls (such as U+202E and the isolates U+2066–U+2069) show as plain U+XXXX in the header (Spectrum copies the slotted label as text into its shadow label) and as chips in the step row and its tooltip, so a label can't reorder how it reads; zero-width joiners and variation selectors stay so emoji sequences render, and emoji tag characters show as chips.

**Spectrum notes.** A step's description is at most 340 px wide (`.swc-ResponseStatusStep-detail` has no part or custom property for it), hence the own region; a public hook for that width would let it use Spectrum's description.
The header label is one line on a token line height (`--_swc-response-status-label-line-size` and `line-height: 0` on the status), because its cross-fade otherwise lays it out 1.4 px off; and the label slot is never empty while active, because Spectrum would show the running step's own label, which changes with every chunk.

Open licks, statuses and steps hold for every view of the chat on the same model, so a layout switch keeps them.

**Decision cards.** Pending permission requests (`sudo-request` licks with `state: 'pending'`) and open questions are cards in the centre column (`.decision-turn[data-pending]`, `data-id` the lick's or question's), inset like error cards, with **Deny** then **Allow** (`data-action` `deny` and `allow`), or the question's options, on the right.
A request's command (its `body`, `pre.command`) shows whole and wraps, monospace on a borderless grey well; a long command makes the card taller and the region scrolls.
As in the approval dialog, **Allow** stays disabled, and a click on it is refused, until the end of the command has been in view (a zero-size `[data-end]` after its last line, inside the region); a command whose card fits is seen at once, and once seen it stays seen while the request waits.
When the newest card is taller than the closed region, the region scrolls down to its buttons once laid out, but only when that brings Deny and Allow above the bottom fade without scrolling past the command's first line (or the card's top without one); otherwise the card stays at its top with requester, countdown and text in view; if the region shrinks so its buttons no longer fit, it scrolls back to the card's top; it stops doing this for that card once the reader scrolls, presses, touches, types or focuses in it.
Deny and the countdown always stay; guests and timed-out requests show the command without the gate.
For half a second (`SliccChat.arming`, ms) after any change to the region's Deny and Allow buttons (a card appearing, going or replacing another, a button enabled, disabled or moving), no click on them counts: a pointer click only when its press started after that, a keyboard click only after it, so a double-click or a quick second key can't answer the next request.
The buttons are checked on every render, when they, their cards, the region or the header change size, and on window resize (only nodes on screen are observed); scrolling the region and hidden cards' buttons don't count. Question cards aren't guarded.
A request with `expiresAt` counts down as m:ss, hidden from screen readers, which hear its end time, then "Less than a minute left" and "Timed out"; a timed-out request (`data-expired`) loses its buttons.

While pending, cards leave the log for their own opaque region between the header and the log (`section.asks`, named "Waiting for you", a hairline and soft shadow on its bottom edge), so they never cover the transcript; the log keeps an empty marker where each was asked (`.ask-place[data-place]`, the card's `data-id`).
The region shows the newest card; with more waiting, a bar (**N waiting**, `data-action="show-waiting"`, `aria-expanded`) shows them all, oldest first (`.asks[data-open]`), and the countdown of the soonest timed card it hides.
A hidden card stays mounted (`.ask[hidden]`), so a typed answer survives, and a new ask never hides the focused card: the list opens instead; showing another agent closes the list and its details.
Open, each card is compact: title line, command and actions, the text cut to one line with the rest behind **Show details** (`data-action="ask-detail"`, `data-detail` while shown).
The region takes at most half the chat's height and always leaves the log room for the composer and its fade (a few lines more while closed); past that it scrolls inside, the bar stays on top, a bottom fade (`.asks[data-more]`) says more is below, and the scrollbar shows on hover and focus.
Every card is a tab stop before its actions, and focusing anything in a card scrolls the whole card into the region, or only the focused control when the card is taller.
Clicking a waiting card (not its controls), or <kbd>Enter</kbd> on it, scrolls the log to where it was asked, at the bottom of the view above the composer.
When a focused card leaves (answered, timed out, decided elsewhere), focus moves to the newest card still waiting, else the composer; a timed-out card goes back to its place in the log.
Under `prefers-reduced-motion` nothing animates and scrolling is instant.

**Header.** One row that never wraps: a status mark shaped by status (`data-agent-status`, status in its `aria-label` and tooltip, focusable, no visible word; `CanvasText` in forced colours), a model picker naming each model's provider that leaves out classifiers and models with `tools: false` (with none on offer, **Set up a model**, `data-action="set-up-model"`, opens Settings), the thinking picker, the context meter and **New conversation**, which calls `clear` and puts focus in the composer (on a cone that can freeze, its tooltip says the old conversation stays in the Freezer).
Short of room, the model picker's label ellipsizes, and under 560 px (`header[data-compact]`) New conversation is icon-only with `accessible-label` and tooltip.
The pickers re-read `models()` on `settings`, `accounts` and `agents`.
When a live agent's model, or `Settings.model`, is no longer offered and its provider (the id before `/`) isn't a connected account, it moves to the offered chat model with `default: true`, else the first; frozen agents are left alone, and so is everything on a follower unless it has Control and is connected.
The chat re-runs this on `follow` and `readOnly`, and `<slicc-app>` does too when it binds and on those events, so a new cone on a provider that isn't set up moves at once.

**Scrolling.** The transcript pads its end and its `scroll-padding-block-end` by the composer's measured height plus its fade (`--composer-fade`, 72 px; 0 under `prefers-reduced-transparency`, `forced-colors` and without a composer), so the last line sits a line above the glass and a focused element scrolls clear of it.
The log follows new content only within one `line-height` of the bottom; scrolling up by wheel, touch, keys or scrollbar stops that, and the log then keeps its place through re-renders and ticks, and content growing above the view doesn't move what's in view.
New output while scrolled up shows **Jump to latest** (`data-action="jump-latest"`) over the log's bottom edge, "Jump to latest (2 new)" once there are new items; it, scrolling back to the bottom, or the reader's own send resumes following.
While it follows, a log that gets shorter or a latest card that grows doesn't scroll that card's top out of view: a card that fits shows whole, a taller one keeps its top at the top of the log; a new item, a streaming reply and Jump to latest still go to the very bottom.

**Older messages.** With the agent port's optional `hasOlder(agentId)`, the log pages back: while less than a screen from its top and `hasOlder` is true, it calls `older(agentId, id)` with the first message's id, one load at a time per agent, and renders the earlier messages from `messages()` once the port emits `messages`, never from what `older` resolves with.
The first turn in view keeps its place (its offset is measured before the render and restored before the next paint, with the follow bookkeeping), so the jump never reads as the reader scrolling.
It loads until the log is more than a screen above the view or the start is reached; an empty answer, or one that leaves the first message unchanged, is the start, and it doesn't ask again for that agent until its first message changes or it is shown again.
While there is more, the top reads "Loading earlier messages…" (`[data-older=loading]`, `aria-busy` while loading); a rejected `older` shows "Couldn’t load earlier messages." with **Retry** (`[data-older=failed]`, `role="alert"`, `data-action="retry-older"`) instead of trying again; a load that ends after another agent is shown touches only its own conversation; without `hasOlder`, it never calls `older`.

While a reply streams, its status icon follows what it does: a pencil for an edit, a page for a read, a magnifier for a search, an eye for the browser and an hourglass for any other tool; thinking and text keep the AI logo.
Between the header and the transcript, a `<slicc-notices>` shows the model's notices.
On a follower without Control, or while the agent port's `readOnly()` returns a line, a note (`p[data-follow="watch"]`, that line first, else the follow-based one) takes the composer's place, the header shows the model's name instead of the pickers and New conversation, and there's no suggested follow-up.

**Link previews.** With a `previews` port (see Model), links in a finished reply's Markdown become Spectrum cards (`<slicc-link-card>`, `data-key` the link's key, `data-state` `loading`, `ready` or `none`): the image, the title as the link (new tab, `noopener noreferrer`), the description, favicon, site name, the link's real host, and a line of facts (author, date, version, file type and size).
A link alone on its line in a top-level paragraph (a bare URL, `<url>`, `[text](url)`, also in bold or italics, only punctuation around it) gets a card under that paragraph, at most three per message (`maxInline`).
On a device with hover, a message whose only link (counted by key: no fragment or tracking parameters, sorted query, no trailing slash) sits in a sentence gets its card under the message (`.unfurls[data-unfurls=single]`); hovering any other link opens its card in a popover (`swc-popover.link-hover[data-surface=link-preview]`, after 400 ms, without moving focus, closing 250 ms after the pointer leaves link and card, and moving to another link opens that one's card), and so does focusing it (after 150 ms).
A focused link is described by the card (`aria-describedby` on a hidden `#link-preview-hint`, "Preview: {title}, {host}.", plus "Press Tab to reach Merge and Close." for a pull request with actions); <kbd>Tab</kbd> moves into the card's actions, <kbd>Shift</kbd>+<kbd>Tab</kbd> off the first goes back to the link with the card open, <kbd>Tab</kbd> off the last or <kbd>Esc</kbd> closes it and refocuses the link, which doesn't reopen until focus leaves it, and focus leaving both closes it; after a press sends, focus stays on the card's "Asked to merge" note.
On a touch screen (`(pointer: coarse)` or `(hover: none)`), up to four compact cards (title, favicon, site and host) are listed under the message instead (`.unfurls[data-unfurls=compact]`).
A card asks the port only once within 200 px of the log's view, once per port and key; a link the port has nothing for (`null`, a rejection or no title) gets no card and leaves no gap.
Never unfurled, and never asked about: links while a reply streams, in code, around images, to the page's own origin, with credentials, to ports other than 80, 443, 8080 and 8443, to `localhost`, private and other non-public addresses, single-label and LAN names (`.local`, `.internal`, `.lan`, `.corp`, …) and reserved names (`.test`, `.example`, `example.com`, …), sign-in paths and URLs carrying secrets (`?token=`, signed S3 and GCS URLs, …), checked after repeated percent-decoding (so `%6Cogin` and `%2572eset-password` count, and a path or parameter name that doesn't decode is refused), and hosts that always end at a login or bot wall (Slack, Atlassian, Teams, SharePoint, Google Mail, Calendar and Meet, Zoom, Figma, Amazon, …).
Images and favicons load only from `https:`, `blob:` and `data:image/…` URLs, without a referrer, and one that fails to load is removed.
A GitHub pull request's card has **Merge** and **Close** (`data-action="pr-merge"`, `pr-close`) unless the chat is read-only: the first press arms the button (**Confirm merge**, negative, for four seconds, `SliccLinkCard.armedFor`), the second sends the agent `Clicked **Merge** on the link preview for owner/repo#123: https://github.com/owner/repo/pull/123`, queued after the current turn while busy, and the card says "Asked to merge" (with "after the current turn" when queued); the agent decides what to do.
`linkPreviews: false` in the settings turns the cards off.

**Empty, starting and disconnected.** An empty chat says "No messages yet.", watch-only too.
While the agent port's `starting()` returns a line, there is no empty state (`[data-empty]`): the embedder's notice says what's going on, and the header, with no agent yet, shows a neutral "Starting…" light (`[data-starting]`) instead of "No agent"; a chat whose agent isn't listed yet says "The conversation shows up here once the agent starts." under an indeterminate progress circle (`.empty[data-loading=starting]`).
With no line, a chat whose `agent` isn't listed is disconnected: a neutral "Disconnected" light (`[data-disconnected]`), "The conversation shows up here once its agent connects." under a progress circle (`.empty[data-loading=disconnected]`), and a disabled composer with "Waiting for the agent to connect…", until the agent is listed; the agentless chat with no agents still reads "No agent".

**Guest seat.** With the model's `seat` set, the chat is a guest's page: the header shows only the cone's name (`[data-seat-cone]`) and status, with no pickers, meter or New conversation.
The guest's own messages (`origin` `guest` whose `seat` is the seat's `id`, or, without a `seat`, whose `from` is its `label`) read as the reader's own; other guests read "From {label}" and the host "From the host".
An open question or permission request takes the normal card border without buttons, form or countdown, stays in the log (no `data-pending`) and says "The host answers this." (`[data-host-answers]`, subdued); once answered it shows the answer as everyone sees it.
A reviewed guest message's outcome (a notice titled "It was approved.", "Nobody approved this in time.", "It was declined." or "It was withdrawn.", with the message as its text) reads as the quoted message cut to one line, then the outcome (`.marker[data-ended]`); an approved one shows only "It was approved.", since the delivered message follows.
Inline sprinkles are inert with "View only on this device", error cards have no action, there's no suggested follow-up, models aren't settled, files can't be dropped, and an empty guest chat says "No messages yet."

##### `<slicc-notices>`

The model's `notices` as in-line alerts with their actions and a close button (none with `dismissible: false`), after a banner from the `tabs` port when another tab is paused or runs a different SLICC, and a warning for each waiting approval when the `approvals` port has no `decide` (`[data-approval-notice]`, with `[data-approval-kind]`); renders nothing without any.

##### `<slicc-approvals>`

The model's waiting `approvals` as a modal alert dialog, one at a time, oldest first, except that every time-limited request comes before any extension request: a new sudo or guest request takes the place of a showing extension request, which comes back after it. `<slicc-app>` mounts it; it renders nothing without `approvals.decide`.

**Always allow** (**Always allow in this directory**, with the cwd in its hint, for `alwaysScope: 'cwd'` with a `cwd`) shows when `offersAlways(approval)` is true, and the element's `decide()` sends `always` only when that holds for the live approval with that id in `list()`, so a stale dialog can't send it.
For a sudo request, `offersAlways` needs `always` and a level 1, 2 or 3 verdict: a level-less sudo never offers Always allow.
Guest requests offer it whenever `always` is true; tray requests never do.

**The command** (`[data-command]`, or a guest tool call's `[data-summary]`) shows whole and wraps, in a box of at most `min(16lh, 50dvh)` that scrolls past that; a closed request shows it whole.
Always allow and Allow once stay disabled, and the element's `decide()` takes nothing but `deny`, until the end of the command has been in view (a zero-size `[data-end]` after its last line), which is at once when it fits; once seen it stays seen while the request waits, and while it isn't, a subdued `[data-allow-hint]` says "Scroll to the end of the command to allow it."
The dialog keeps one width, and its buttons stay put: Deny at the start of the row, Allow once at its end, so Always allow appearing or going moves neither.
The verdict, its note, the allow hint and Always allow's hint (`[data-always-hint]`, shown whenever Always allow is offered) share one fixed-height box (`[data-notes]`, `min(9lh, 30dvh)`, scrolling when it overflows; the level block is as tall as its text, and the two hints keep to its bottom), so nothing above the buttons changes height as the verdict arrives.
"{n} more requests are waiting." (`[data-more]`) keeps its line even while none wait.

**Control characters** in the sudo command, target, requester name and place, and cwd are shown: C0 controls as Unicode Control Pictures (␍ CR, ␊ LF, ␉ TAB), DEL as ␡, and C1, format, default-ignorable characters and line/paragraph separators as uppercase `U+XXXX` (at least four digits).
LF keeps its line break after ␊ in the command and shows only ␊ in paragraphs; ordinary spaces stay spaces.
Each shown control is a chip with its name or notation as accessible label and title (Control Pictures also show a readable abbreviation); joiners, variation selectors and emoji tag characters are chips too, so an argv or path can't hide them; clamped and full views show the same symbols.

**Verdicts.** Sudo and guest requests show the verdict under the command, in a live region (`.judge[aria-live=polite]`) inside `[data-notes]`.
A level verdict is a block (`.judged[data-verdict][data-level]`): level 1 "Routine." (`routine`, positive subtle), level 2 "Changes permissions." (`permissions`, notice) or level 3 "Could harm the system." (`harm`, negative, alert-triangle icon), then the reason, then "It fits what you asked for." or "It isn’t clear it serves what you asked for." when `aligned` is set.
While `judging` it reads "Checking…" (`checking`); with no verdict and a `verdictError`, "No verdict: {verdictError}" (`none`).
A verdict with only a `decision` reads "The automatic check would {decision} this: {reason}" or "The automatic check wasn’t sure: {reason}" (`p.verdict[data-verdict]`, the decision in the attribute).
The reason and `verdictError` show control characters as chips and are cut at 300 characters.
A sudo request without Always allow says "Always allow isn’t offered for permission changes." at level 2 and "Always allow appears only with a level 1 verdict." with no verdict (`[data-verdict-note]`).
No level adds a confirm step: Deny and Allow once work at every level.

**Focus** starts on Deny (on Close once `decide` rejects) and goes back, after any answer, <kbd>Esc</kbd> or Close, to what had it when the dialog opened; inside a terminal, to that `<slicc-terminal>` through its own `focus()`, even if it remounted.

**Guest requests** (`guest-message`, `guest-tool`) get their own copy, the guest's text as plain text (`[data-guest-text]`), attachments (`[data-attachments]`), the automatic check's verdict (`[data-verdict]`), and Deny and Allow once, plus **Always allow** (`data-action="always"`) with a hint saying what it covers when `always` is `true`; the body carries `[data-approval-kind]` and fills the dialog's width at every size.

**Tray requests** (`tray`) get their own title and one sentence (`#asking`), and only **Deny** (`deny`, focused) and **Allow once** (`once`).

**Click requests** (`click`) are an `information` alert dialog, without the warning icon, with their own `title` and `body` (`#asking`), **Cancel** (`deny`, focused) and a button labelled with their `action` (`once`), no verdict and never Always allow; one with `here: false` adds "Click in SLICC’s tab on {device.name}." (`[data-where]`), offers only **Cancel**, and its countdown reads "Cancelled automatically in m:ss.".

**Capture requests** (`capture`) read "Allow a guest’s capture?" with "{agentName ?? 'This cone'} wants to use your {what} for {name}:" and the capture line in a box (`[data-capture]`), then the verdict, **Deny**, **Allow once** and, when `always` is `true`, **Always allow**, as for a guest tool call; its levels read "Routine capture." (1), "Records what you share." (2) and "Could expose something private." (3), with the same `data-verdict` names and colours.

**Extension requests** (`extension`) ask to load an owner-approved pi extension: "Load a pi extension?" with "The agent wants to load this pi extension:" (`#asking`), then a box (`dl[data-extension]`, scrolling past `min(8lh, 25dvh)`) with Package (`[data-package]`), Version (`[data-version]`), the full SHA-256 as selectable text (`[data-integrity]`) and Folder (`[data-dir]`, the canonical `dir`), each bidi-isolated.
Under it a focusable box (`[data-details]`, scrolling past `min(10lh, 30dvh)`) holds "Found by a quick scan of its code: {registers}. It may register more." (`[data-registers]`) and "It loads {n} files:" with the hashed files (`[data-files]`): `.` and `..` resolved, a file inside `dir` shown relative to it, any other with its full path flagged "outside the package" (`li[data-outside]`).
Right above the buttons a warning (`[data-extension-warning]`) says its code runs inside the agent with the agent’s access, that this exact version loads again without asking, that a changed file or an upgrade asks again, and that Deny is remembered too.
There is no verdict, only **Deny** (`deny`, focused), **Later** (`later`) and **Allow this version** (`once`, which the agent keeps for that exact build), never Always allow, even when `always` is `true`.
**Later** and <kbd>Esc</kbd> hide it on this device without deciding: it stays pending in Approvals and shows again when replaced (a new hash, say) or on the next page load, since a deferral isn't stored.
It never expires, so instead of a countdown it reads "It waits until you answer. Later keeps it in Approvals." (`[data-waits]`, no `[data-timer]`), and the dialog doesn't tick while only extension requests wait.
Allow this version needs a full identity: an `integrity` of 64 lowercase hex digits, an absolute `dir` and a non-empty `files` of absolute paths.
Without one, such as the vault's masked item (every text field `WAITING`, `files` `[]`), the dialog reads only "The agent wants to load a pi extension." and, above the buttons, "Package details aren’t available yet, so it can’t be allowed." (`[data-allow-hint]`), with Allow this version disabled.
An item whose text fields aren't strings or whose `files` isn't an array of strings reads "Package details are incomplete, so it can’t be allowed." and offers only Deny and Later.
An extension item without a string `id`, numeric `createdAt` and `expiresAt`, and a `requester` with a string `kind` and `name` is skipped by the dialog, the Approvals panel and the notices, and never holds up other requests.
The element's `decide()` takes Allow this version only while the item under that `id` is still the one shown (its `createdAt`, name, version, integrity, scan, folder, files and requester); when it changed, the dialog shows the new details and the half-second guard starts again. Deny always goes through.

**Secret requests** (`secret`, `dialog[data-kind=secret]`) read "Enter a value for {name}?" (`mode: 'enter'`) or "Reveal {name} to a program?" (`reveal`).
Under the title is the trusted block, which only bios and the kernel fill: "{name} ran this[ in {where}]:" for an agent or "You ran this[ in {where}] (as {name}):" for a user, then the command (`[data-command]`, `process.exe` followed by `argv[1…]`, each word shell-quoted, since `argv[0]` is the program's own choice), then "In {cwd}"; the command follows sudo's box, chip and end-in-view rules.
Then the untrusted `prompt`, if any, in its own block (`[data-prompt]`) under "From the agent, not checked by SLICC:", with control characters as chips, cut at 200 characters.
With `reveal`, a negative block (`[data-reveal]`) says "{exe} gets the plaintext. It can send it anywhere.", plus "The agent asked for this." when `requester.kind` is `agent`.
The body is the vault's own frame (`[data-value-frame]`, a `<slicc-vault-value>` on `vault.valueFrame(id)`): the value is typed and Save or Allow clicked there, so spectrum never sees the value and can't fake the consent.
The frame is `inert` until the end of the command has been in view, with "Scroll to the end of the command to answer it." (`[data-allow-hint]`) until then; without `vault.valueFrame`, "The vault isn’t available here, so this request can only be denied." (`[data-id="no-frame"]`) stands in its place.
The title and the notice show control characters in the name as chips.
The only button is **Deny** (`deny`, focused); the element's `decide()` takes only `deny` for a secret, and only while that request is the one showing (not once denied, answered in its frame, closed or ended); a late `escape` from the frame does nothing.
A listed request that is replaced (same `id` with another `createdAt`, command, mode, name, `reveal`, prompt or requester), or an `id` that comes back after leaving `list()`, counts as new: a new frame, the end unseen again, and the half-second guard again.
Escape on the dialog denies, and so does the frame's `escape` event (Escape pressed inside the frame).
The frame's `done` for this request closes the dialog and moves on, with no "answered" dialog; its `gone` shows "Secret request timed out" (`expired`) or "Answered elsewhere", or closes silently (`withdrawn`), except for a request this tab denied or answered; its `error` shows under the frame (`[data-frame-error]`).
A secret request that leaves `list()` without `ended` before `expiresAt` closes silently, because `done` and the list change can arrive in either order.
Focus then goes back as for sudo, to the `<slicc-terminal>` that had it.

`valueEntry` (from `/ui`, `true`) says that every value entry point in this UI (the composer's Share a secret, Settings › Secrets Add and Replace, Settings › Accounts key fields) uses `vault.enter` and `valueFrame` whenever the port has `enter`, so an embedder can stop taking values through `put` only from a UI that has it; `<slicc-value-request>` still answers older `value` requests with `put`.

**Run later.** When a waiting sudo request from an agent (`requester.kind` `agent` with an `agentId`) ends `expired`, the port has `run` and `history`, its record in `history()` has `runnable: true` (the dialog follows `history` events, so a record that turns runnable later shows it then) and the element's `panel` is set (`<slicc-app>` sets it while it offers the `approvals` surface), the "Sudo request timed out" dialog adds "You can still run it from Approvals." (`[data-run-later]`) and **Open Approvals** (`data-action="open-approvals"`), which closes the dialog and opens the Approvals panel at that row (a `show-surface` event with `{ id: 'approvals', section: <approval id> }`, handled by `<slicc-app>`).

`approvalKinds` (from `/ui`) is a frozen array of the kinds this build shows (`sudo`, `guest-message`, `guest-tool`, `tray`, `secret`, `click`, `capture`, `extension`), so an embedder can hold back kinds an older UI would leave waiting unseen.

##### `<slicc-approvals-panel>`

The Approvals panel (`approvals`): every request in the `approvals` port's `history()`, newest first as sent, on the panel layer.
The bar (`.bar[data-surface="approvals"]`) has three filters (`[data-filter]`, `aria-pressed`, the selected one `.selected`): **Open** (`pending`, with a notice count badge, `[data-count]`, while any wait), **Decided** (`approved` and `rejected`) and **Timed out** (`unanswered`); it opens on Open.
Under Decided, withdrawn requests fold behind **Show withdrawn ({n})** (`data-action="show-withdrawn"`, `aria-expanded`, then **Hide withdrawn**); an empty filter says so (`[data-empty]`).
Rows sit between rules, not in boxes, a row's run set off by space.
Each row (`li.row[data-id="<approval id>"][data-kind][data-state]`) shows:

- the kind (Sudo, Guest message, Guest tool call, Tray, Secret, Click, Capture, Extension), the requester with its `where` (`[data-requester]`) and how long ago it asked;
- the command in monospace (`pre[data-command]` for sudo, secret and guest tool calls, `[data-summary]` for the rest, control characters as chips), with "as {target, or root} · in {cwd}" for sudo and "in {cwd}" for a secret;
- for an extension, `{name}@{version}` (`[data-summary]`, `[data-package]` and `[data-version]` bidi-isolated), the short hash "sha256 {first 12 hex}" as a disclosure (`details[data-integrity]`) that opens to the full hash, and "in {dir}" (`[data-place]`), or only "Package details aren’t available." (`[data-summary][data-unavailable]`) without a full identity;
- a state badge (`[data-badge]`: Open, Allowed once, Always allowed, Denied, Timed out, Withdrawn; an extension's allowed answer reads Allowed) with who decided and when ("by {decidedBy} on {device}, 5 min ago", `[data-decided]`);
- the verdict level ("Level 2 · Changes permissions.", `[data-level]`).

Open rows have the dialog's buttons for the live request in `list()`: **Deny**, **Deny and stop**, **Always allow** and **Allow once** (`data-action` `deny`, `stop`, `always`, `once`), offered by the dialog's rules.
The same half-second guard applies after the buttons move (checked on every render, when the list, a row or a button changes size, and on window resize, with positions relative to the scrolling list, so scrolling doesn't re-arm but a resize, zoom or dock reflow does), and the same end-of-command rule: Always allow and Allow once stay disabled, and `decide()` refuses anything but `deny` and `stop`, until the row's `[data-end]` has been in view ("Scroll to the end of the command to allow it.", `[data-allow-hint]`), seen again after the request changes; a rejected `decide` shows in the row (`[data-error]`).
An open extension row has Deny and Allow this version, no Later, and shows the dialog's disclosure above its buttons (`[data-details]`, `[data-extension-warning]` and, without a full identity, `[data-allow-hint]`); its `decide()` follows the dialog's rules, taking Allow this version only with a full identity and while the row still shows the live item's package (name, version, integrity, scan, folder and set of files, so `history()` and `list()` may differ in anything else, such as the requester's `where` or the order of `files`); otherwise the row shows the new details and the guard starts again.

**Run now.** A Timed out sudo row with a `runnable` and no `run` offers **Run now** (`data-action="run-now"`) when the port has `run`.
With `runnable: true` it opens a confirm (`dialog[data-run-confirm="<approval id>"]`, "Run this now?") with the command, "As {target}", "In {cwd}", the verdict, "Asked {age} ago" and "Runs as {target, or root} now, without a terminal or input. {requester} will be told when it starts and when it ends." (`[data-warning]`), **Cancel** (`data-action="cancel"`, focused; <kbd>Escape</kbd> cancels) and **Run now** (`data-action="run-confirm"`), which calls `run(id)` after the half-second guard and only once the end of the command in the confirm has been in view (until then disabled, with "Scroll to the end of the command to run it.", and the element's `run(id)` does nothing).
With `runnable: { reason }` the button is disabled and the reason shows next to it (`[data-run-reason]`, subdued, control characters as chips).
A rejected `run` shows its sentence in the row (`[data-error]`); the confirm closes by itself if the record stops being runnable, and when the record's approval changes while it is open (command, target, cwd or verdict) it shows the new one, with the end unseen again and the guard restarted; its guard also restarts when it or its buttons move.
A row with a `run` shows it (`[data-run]` with the run state, `data-exit` with the status): **starting** a spinner and "Starting…"; **running** a spinner, "Running · pid {pid} · m:ss" (the time ticks every second, `aria-hidden`, so only the state words, in their own polite live region `[data-run-said]`, are announced) and **Stop** (`data-action="stop-run"`, with `stopRun`); **done** "Exited with status {n} after m:ss" (`data-exit-warn`, negative, when not 0), "Ended by {signal}" or "its exit status is unknown"; **stopped** "Stopped after m:ss"; **failed** the kernel's sentence (`error`).
A done or stopped run with a non-empty `survivors` list adds "Still running: pid {n}, …" (`[data-survivors]`) and the same **Stop**, which calls `stopRun` until the list clears; done and stopped runs offer **View output** (`data-action="view-output"`) and **View errors** (`view-errors`), opening `stdout` and `stderr` in a file tab (`open-file`). "Run now by {by} on {device}, {when}" follows.
`reveal(id)` (`panel open approvals --section <approval id>`, and the `show-surface` event from the dialog and from a sudo-run lick) selects the row's filter (Decided with withdrawn shown for a withdrawn one), scrolls the row into view, focuses it and marks it `data-highlight` until the next click or key in the panel.

##### `<slicc-follow>`

The model's `follow` state.
By default a header chip (`#chip[data-follow]` with the link state: **Connecting to**, **Following**, **Reconnecting to**, **Unlinked from** or **Can’t reach** the owner; `compact` keeps only a follow icon and the light) whose popover says what this device can do (`[data-can]`), that the conversation may be out of date while reconnecting and, with Control, that sending waits (`[data-reconnecting]`), and has **Leave** (`data-action="leave"`, behind a confirm unless unlinked).
With `page`, the full page for `connecting`, `waiting` (connected without View: "Waiting for {owner} to allow this device"), `unlinked` and `failed` (`[data-follow-page]`), with **Try again** (`data-action="retry"`) when failed and the port has `retry`, and **Leave**.
A rejected call shows its message (`[data-error]`).
Renders nothing without the port.

##### `<slicc-composer>`

The message box, on Spectrum Web Components 2.0.0-beta.6.
Its accessible names stay "Message" for the textarea, "Send" ("Steer" while busy), "Add" for upload and "Stop", through `accessible-label`, `send-accessible-label`, `upload-accessible-label` and `stop-accessible-label`; attachment navigation stays "Show previous attachments" / "Show more attachments", and the strip "Attachments", through their `*-accessible-label` attributes.

**Keys.** <kbd>Enter</kbd> sends, or steers a running reply (the message joins after the current tool round, without interrupting); <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Enter</kbd> queues a follow-up that runs after the reply and can be withdrawn; <kbd>Shift</kbd>+<kbd>Enter</kbd> adds a line; <kbd>Tab</kbd> takes the suggested follow-up; <kbd>↑</kbd>/<kbd>↓</kbd> at the start or end walk this agent's history; <kbd>Esc</kbd> stops.
`/` completes commands (`/clear`, `/compact`, `/model`, `/thinking`, `/scoop`, `/stop`, `/freeze` when the port can freeze, `/theme`) and their arguments; `@` mentions agents and files.
There's no row of key hints: the keys are the field's accessible description ("Enter sends, Shift+Enter adds a new line, / lists commands, @ mentions.", and while a reply runs "Enter steers, Ctrl+Enter queues, Escape stops, …"; with send on Enter off, Ctrl+Enter sends and Enter adds a line).
<kbd>Esc</kbd> in the `+` menu closes it from any item and refocuses `+`, and goes no further, so it doesn't also stop a reply.

**Attachments.**

- From the computer: the OS picker keeps each file's real type (images as `image`, text as `text`, other binaries as `file`).
- From SLICC's files: **Attach a file from SLICC** refreshes the list on `files` events and when the popup opens; with `files.readBytes` it attaches through `addFiles` with the real MIME kind and keeps the path, and a read failure is an error chip, never silent.
- Paste and drop: 100 MB each; a dropped folder (told apart by its drag entry) becomes a “Folders can’t be attached” chip, and an unreadable file a “Could not read the file” chip.
- **Take a screenshot** (`value="screenshot"`) prefers `capture.still()`, else the active browser tab through `browser.screenshot`, and never fails silently: with neither it attaches "No screen or browser tab to screenshot", and Chrome denial and other failures become error chips too. When `NotAllowedError` meets a matching Capture and devices switch that is off (`switches` keys `screen`, `camera`, `microphone`), the chip keeps the full reason on its `title` and shows a short subtitle naming Settings ("Microphone is off. Turn it on in Settings."); otherwise the port's `error.message`, then a generic fallback.
- **Record audio** / **Record video** (`data-action="record-audio"` / `"record-video"`), with a `capture` port (video only when `capture.kinds` includes `'video'`), call `capture.record('audio'|'video')` inside the click; the live chip's Stop is the recording's `stop()`, `cancel()` discards, and a finished blob attaches like an upload (`kind` as `addFiles` decides); `NotAllowedError` / `NotSupportedError` attach an error chip, and a user cancel (`AbortError`) attaches nothing.
- A shared secret, by name only (below).

Error chips never go to the agent: `send` keeps only attachments without `error`, and a message that is only an error chip doesn't send.
A file over 100 MB, or over the agent port's optional `attachmentLimits()` (`{ image, text, file, total }` in bytes, each optional; the smaller of it and 100 MB applies per attachment of that kind, and `total` to all together, counted by `size`, leaving out ones attached only by `path`), is a “Too large: attachments are limited to …” chip; attachments over `total` show “These attachments add up to more than …; send them in separate messages.” above the field (`[data-send-error=together]`).
While either is there, Send is disabled and <kbd>Enter</kbd> sends nothing, so text and attachments stay until the attachment is removed.

**Sharing a secret.** With `vault.enter` and `valueFrame`, the popup (`form.popup.secret`) takes only the name (`input[name=name]`) and never shows a value input: **Share** (`data-action="share-secret"`) attaches a name the vault already has at once, and for a new name opens `vault.enter({ name })` and shows the vault's own field (`slicc-vault-value`, `form.popup.secret[data-entry]`), attaching the name on the frame's `done`.
For a name the vault has, **Replace value** (`data-action="replace-secret"`) asks before it replaces, then opens `vault.enter({ name, replace: true })`.
**Back** (`data-action="back-secret"`) cancels the request and returns to the name; **Cancel** (`data-action="cancel-secret"`), a press outside the form, Escape and the frame's `escape` cancel it and close the popup (Cancel is disabled and a press outside ignored while a share is pending).
`enter`'s refusals, the frame's `error` and a `gone` frame ("The vault’s field timed out. Try again.") show inline; a locked vault unlocks in that field; while the vault is away it attaches the name only and opens no request, and a field already open stays.
Without `enter`, with `vault.put`, the popup takes the value too, checks it like Settings › Secrets, puts it in the vault and attaches the name, showing errors inline and clearing the field; an empty value shares a name the vault already has, and a new value for one asks before replacing; while the vault is away (`availability()` `connecting` or `waiting`) or locked it takes no value and says so; without `put` it attaches the name and says to add the value in Settings › Secrets.
The popup closes on Cancel, a press outside and Escape (the first two not while a share is pending), each clearing the typed value.

**Around the field.** A composer dip (`dip`, set by `<slicc-chat>`, see Composer dips) takes the field's place until it licks or is dismissed; the draft and attachments wait under it.
Queued messages wait above it in a dashed box (`--swc-neutral-visual-color`, 3:1 or more against the composer in both themes), to send now or drop; a steer the agent still holds (`mode: 'steer'`, `li.queued[data-mode=steer]`) reads "Sends at the next step" and can only be dropped.
Model and thinking pickers.
It floats over the end of the transcript on a frosted layer that fades out over `--composer-fade` above its top edge; under `prefers-reduced-transparency` the layer is solid, and under `forced-colors` it is `Canvas` with a top border.
The field's decorative status icon follows the input: the AI logo when empty, a pencil while typing, a brush for a moment after <kbd>Backspace</kbd> or <kbd>Delete</kbd>, a microphone while dictating; it stays the AI logo while a reply streams, and swaps without animation.
Drafts are kept per agent.

**Push to talk.** Where the browser has speech recognition, the `+` menu ends with **Enable push to talk** (`settings.pushToTalk`, off by default), a checkable item (`menuitemcheckbox`, `aria-checked`) described as "Hold Alt+M to dictate" that stays open when toggled; Settings has the same switch.
While on, holding <kbd>Alt</kbd>+<kbd>M</kbd> in the field (by `code`, so <kbd>Option</kbd>+<kbd>M</kbd> on a Mac types no µ; not with Ctrl, ⌘ or Shift, nor during IME composition) dictates into it, the field's description ends with "hold Alt+M to dictate", and releasing either key or leaving the window stops it.
Without speech recognition there is no item and no switch, and Alt+M types as usual.

**Connection.** On a follower while the link reconnects, the field is disabled and says so; the draft stays.
With no `starting()` line, a composer whose agent isn't listed is disabled too, with "Waiting for the agent to connect…", and takes no files, until the agent is listed.

**While the agent starts** (the agent port's `starting()` returns a line) the composer stays usable: its placeholder is that line, there are no `/` or `@` popups, and a send, attachments included, adds a row above the field reading "Sent when the agent starts" (`li.queued[data-mode="starting"]`), which can be dropped (`data-action="unqueue"`); a row with text and files says how many files go with it (`[data-files]`).
Whenever the model changes or its agent port fires `starting` or `agents`, and the current port has no line (`null`, or no `starting`) and `agent.list()` has an agent, the rows go in order through `agent.send`, the first per agent as a normal send and the rest with `mode: 'queue'`.
A row sent from a composer showing an agent (a chat tab kept from before a reload included) goes only to that agent and shows only in its composers; one sent with no agent shown (the agentless chat) goes to the model's active agent, else the first, and shows everywhere.
A row whose agent isn't listed once the agent is up isn't sent: it shows in every composer as held, with "Not sent: its conversation isn’t here anymore." (`[data-gone]`) and **Put back**, which puts its text and files back into that composer; if the line clears with no agent, the rows wait for one.
Inside `<slicc-app>`, the app sends them for its current `model`, once, whether or not a composer is connected, so they also go while the chat is hidden (dockview detaches hidden panels); a composer outside an app sends them for its document, once however many are connected.
A line that comes back closes an open `/` or `@` popup.
The rows are kept for the page (the `<slicc-app>` the composer is in, else the document), not the model, so a model swap, a layout switch and a dock rebuild keep them.
They're also kept in `sessionStorage` (`slicc-spectrum.starting`, per origin and tab) until sent or dropped: each row's text and `mode`, and only the name, type and size of its attachments, never their contents; each page rewrites only its own rows.
Only a reload of the same tab (navigation type `reload`) brings them back; any other load, such as a duplicated tab with a copy of the storage, clears them, so nothing is sent twice.
After a reload the rows come back in order with their text; attachments can't be restored, so a row that had any isn't sent on its own.
A row with text and lost files is held (`[data-held]`): an alert icon instead of the clock, a muted second line "Not sent: tides.csv wasn’t kept after reload." (or "Not sent: 2 files weren’t kept after reload.", `[data-lost]`), **Put back** (`data-action="restore-starting"`), which puts its text into the field (after any draft, on a new line), focuses it and drops the row, and **Dismiss**.
After **Put back**, a muted line under the field with a paperclip icon (`[data-reattach]`) names what to attach ("Attach tides.csv again.", "Attach tides.csv and notes.txt again.", and past three "Attach these 4 files again: …"); it's a quiet button (`data-action="reattach"`) that opens the file picker, follows the listed files by name (attaching one drops it, removing it brings it back), hides while all are attached, and goes once the field is cleared or the message sent; the list is kept with each agent's draft, each file once.
A row that had only attachments shows the alert icon, its file names and "Not kept after reload", and reads "Not sent. Attach the files again." (`[data-unsent]`) with **Dismiss**.
Neither kind is sent on arrival or holds other rows back; they stay until put back or dismissed.
Text typed but not sent while it starts is kept for the page the same way, and stays in the field once the agent arrives.

**Vault hold.** While the agent holds tool results for the vault (`agent.hold()`), a status line above it says "Waiting for the vault" or "Unlock the vault to continue", with how many results are held, and offers the vault's **Unlock** button when locked and the model has a `vault`; if the browser blocks the vault window, it says to allow pop-ups.

**Guest seat.** With the model's `seat` set it's a guest's composer: <kbd>Enter</kbd> and the send button send through `agent.send(cone, text)`, <kbd>Shift</kbd>+<kbd>Enter</kbd> adds a line and <kbd>↑</kbd>/<kbd>↓</kbd> walk the guest's own messages.
There's no steer, queue, Stop, attachments (the field is `collapsed`, so its + is hidden and inert, and pasted files are ignored), `/` commands, `@` mentions, + menu or push to talk, it never reads files, and its description is "Enter sends, Shift+Enter adds a new line."
A rejected send shows its message above the field (`[data-send-error]`, `role="alert"`) and puts the draft back, ahead of anything typed since.
The guest's messages waiting for review (`agent.queue()`) show above the field as "Waiting for review" rows (`li.queued[data-mode="review"]`), with no Send now or remove, and the composer never calls `unqueue`.
A quiet line under it (`[data-seat-note]`) says who reviews ("The host reviews what you send before it reaches the agent." for `user`, "An automatic check …" for `agent`, the cone's name for `cone` and `scoop:<name>`), or "You’re chatting with sliccy as {label}." when `gates.messages` is `off`, and adds "Your link expires at {time}." when `expiresAt` is under a day away.

##### `<slicc-files>`

The file system as a `<slicc-file-tree>`, with pending changes as git status.
It starts with the folders of pending changes open; once the user opens or closes a folder, every view of Files on the same model, a rebuilt one included, shows the same folders open.
Opening a file opens it in a tab.
With `files.mountFolder`, **Mount a folder…** (`data-action="mount-folder"`) mounts a local folder, then selects and expands it; with `files.mounts`, a **Mounted** strip lists the mount points (with `files.mountInfo`, a mount with a `source` reads `/mnt/proj · ref-node/proj`, `data-source` on its `.path`), each with **Eject** (`data-action="eject"`, `data-path` the mount point) when the port has `eject`.
With `files.needsFolder`, a **Needs a folder** section lists mount points waiting for a folder, each with **Insert folder…** (`data-action="insert-folder"`, `data-id` the mount point), which calls `mountFolder(path)`.
A failed mount, insert or eject shows its message under the bar.
Above the tree, **Search files** (the shared `sp-search[data-action=search]` from `search.ts`, as in Memory) filters the tree to matching paths while it holds text, or hides it and says “No files match.” (`.note[data-empty]`); a letter or digit typed in the tree moves into it, <kbd>↓</kbd> goes back to the tree, and <kbd>Esc</kbd> in the tree, or opening a file from it, clears the search.
File icons are monochrome, so colour in the tree only means git status.

##### `<slicc-file-view>`

One file (`path`), highlighted, with its pending change and a link to the diff.

##### `<slicc-changes>`

Pending changes with their author by name, following `agents`, so an agent that arrives later replaces its id (also in `<slicc-diff-panel>`'s bar).
It opens the diff and accepts or reverts one change or all (**Accept all**, `data-action="accept-all"`; **Revert all**, `data-action="revert-all"`).
While watch-only (`watchOnly()`: a follower without Control, or the agent port's `readOnly()`), the list and diffs stay but no Accept or Revert shows: a subdued "Watch only" (`[data-watch-note]`, plain text, not a live region) stands where Accept all and Revert all were, and a revert confirmed after that is dropped.
With nothing pending it says "No pending changes. Edits by agents show up here for review.", and only "No pending changes." while watch-only.
Changes with a `repo` show their folder relative to it, and no author when `agentId` is `null`; they group under a header per repository (path and count), even with only one, in the port's order.
In a diff panel narrower than 480 px, Accept and Revert (`data-action="accept"`, `data-action="revert"`) show only their icons.
Revert and Revert all ask with a destructive confirm that says the uncommitted (or, without a repo, pending) changes can't be undone; a failed revert shows its message under the bar.
Accept, Revert, Accept all and Revert all, here and in `<slicc-diff-panel>`, pass each row's `handle` as shown (read when the row rendered, not looked up by path on the click) as the second argument of `accept` and `revert` (`undefined` for a row without one).
When the port's `unavailable()` returns a string, the panel shows it instead of the list, each `backtick` span as inline code in the text's colour, and below it each command once with a **Copy** button (`data-command`, `data-action="copy-command"`).

##### `<slicc-diff-panel>`

The diff of one pending change (`path`), unified or split, with accept and revert, except while watch-only, when a subdued "Watch only" (`[data-watch-note]`) stands in their place and the path keeps its ellipsis.
A change with `before` and `after` both `null` (a binary file, or text over 1 MB) shows “No diff for this file” and Open the file instead, and keeps Accept and Revert.

##### `<slicc-terminals>`

Terminal sessions in tabs, each a `<slicc-terminal>` on the session's `TerminalBackend`.
Sessions stay alive while hidden; `exit` closes the tab.

##### `<slicc-browser>`

What the agents' browser control is doing.
It opens on the most recently driven tab (`.focused`), or on the tab overview: cards (`li[data-id]`, `data-controlled` while an agent drives the tab, `data-pulse` when another tab starts being driven, without switching to it) with a thumbnail, a Loading light only while loading, the agent and a small **Stop <agent>** (`data-action="stop-agent"`), the tab's current intent on one line under the agent (`.intent`), and an address bar to open a URL.
The focused tab is preview-first:

- **All tabs** (`data-action="all-tabs"`) with a tab picker (a list at 720 px and wider) on one row;
- the URL with **Copy** (`data-action="copy-url"`) and **Open** (`data-action="open-tab"`, activates the tab) on the next;
- who's using it (`.driving[data-driving=agent|user|none]`: **Watching <agent>** while an agent drives, **In use** for a controlled tab with no agent and no Stop), with **Stop <agent>** (`data-action="stop-agent"`) in the same row, which keeps its height with or without agent or intent;
- a watching-only preview (`figure[data-view]`: `live` while watching with a frame under 3 s old, `shot` with "Updated N s ago", `none`; captioned **Watching only**) in a 16:10 frame;
- a **Recent actions** feed (`.feed`) filling the leftover height.

Recent actions (`li[data-action-id][data-kind][data-status]`, failures with their error inline) are newest first: the tab's own, then the latest 50, with **Show more** (`data-action="more-actions"`) adding 50 earlier ones each time up to all the port has ("Showing the latest N of M"); the list scrolls and takes focus.
Consecutive identical done actions fold into one row (`li[data-group]`) with a count (`×n`).
Actions with a URL (`open`, `goto`, `request`) expand (`data-action="action-url"`, `aria-expanded`) to the full URL, or the request line, under the shortened one.

**Intents.** While an agent drives the tab, the driving row also reads the intent of its running action on the tab, else of its latest there: **Watching harbor · Filling the order form** (`.driving .intent`, one line, the whole line in its `title`).
Each intent shows for at least a second, held per tab and driving agent (so an agent that takes the tab over shows its own intent, or none, at once): a newer intent waits out the second and the latest then shows, and one that only flashes by in between never does.
When it changes on the focused tab, a polite live region (`[data-intent-announce]`) says it; it says nothing when the panel opens or switches tabs, nor for actions that keep the intent.
An action without an intent, and a tab without one, show as without intents at all.
An action with an intent reads as its intent (`li[data-intent]`, the intent in `.what > .intent`), with what it did under it (`.steps`, each `.step[data-step-id][data-kind][data-status]`, with the URL toggle and `×n`; a failed step has the alert icon with its error, or "Failed", and the row's icon is the newest step's kind, or the spinner while it runs).
Consecutive actions of the same agent with the same intent group into that row, newest first, identical done ones folded inside; its `data-action-id`, `data-kind` and `data-status` are the group's newest action's.
Labels, URLs, errors and intents are text only.
An intent is cut at the first secret-shaped word, as model-written labels are (format controls and invisible characters removed and NFKC applied before checking; a cut intent shows that cleaned form), and kept to 80 characters, cut between whole characters (never inside an emoji) with " …"; control characters and runs of whitespace become one space, and format controls (such as U+202E and U+2066–U+2069) show as chips in the driving row, the feed, the card, their tooltips and the announcement, so an intent can't reorder how it reads; zero-width joiners and variation selectors stay so emoji sequences render, and emoji tag characters show as chips.

The tab the user opened (or **All tabs**) and expanded URLs hold for every view of the panel on the same model; a closed tab lets go, and the panel opens on the most recently driven tab again.
With no tabs and `browser.via` `null` in the network status, it says browser control isn't connected (`data-browser="none"`) with the extension link and the commands to install and run slicc (`curl -fsSL https://get.sliccy.ai/slicc | sh`, then `slicc`, or `npx sliccy@next` with Node).
The Browser rail button carries a dot (`data-driven`) while a tab is in use.

##### `<slicc-settings>`

Theme, the model and thinking level for new cones, composer and diff preferences (push to talk only where the browser has speech recognition), and accounts to connect, reconnect or disconnect.
When the `updates` port has `setDeveloper`, an Updates row has the **Developer mode** switch (`sp-switch[data-setting=developer]`, `checked` from `developer()` on every `items`), described as "Check npm for newer releases that aren't certified yet, and offer them as betas in Install / Update."; while `setDeveloper(on)` is pending it is disabled with `aria-busy` and a progress circle, and a rejection shows under it (`[data-error]`).
A `show-surface` whose `section` is an account id scrolls to that row and focuses its button, and `accounts` scrolls to the Accounts heading (`h2[data-section=accounts]`).
With a `vault` port, **Secrets** (`<slicc-secrets>`) follows.
When the model for new cones was moved off a provider that isn't set up, a quiet note under its picker (`p[data-switched][role=status]`) says “Switched to {model} because the previous model's provider isn't set up.” until a model is picked.

**Signing in.** An account whose status is `signing-in` (or a non-API-key account while its `connect` is pending) reads “Signing in…”; when the port has `cancel(id)`, its row offers Cancel (`data-action="cancel-sign-in"`), and the rejected `connect` that follows shows no error.
An OAuth account that is signing in says “Continue in the sign-in window that opened.”, then, after `SliccChat.closedAfter`, “Closed the sign-in window? Cancel, then Log in again.” (`[data-signing]`).
A `signing-in` account can carry `signIn` (`{ url, code? }`), which counts only while it is `signing-in`: the embedder's `connect(id)` opens the pop-up in the click and sends it to `url`, and Spectrum never opens a window itself.
With a `code` (a device code), the row (`.notes`), the **Add {name}** step (under its buttons, so they don't move) and the chat's expired-session card read “Enter this code on the sign-in page:” over the code in large monospace (`[data-id=sign-in-code]`, `user-select: all`) and a quiet **Copy** (size `m`, `s` in the chat card, `data-action="copy-sign-in-code"`, “Copy the code”) that reads “Copied”, also in a polite status, for two seconds, or “Couldn’t copy” when the clipboard refuses.
A `url` is a quiet **Open the sign-in page** link (`data-action="open-sign-in"`, new tab, `rel="noopener noreferrer"`), for when the window was closed or blocked, only when it is `https:` with no username, password or port, and its exact hostname is a known sign-in host for that account's id (`signInHosts` in `sign-in.ts`: `openai-codex` `auth.openai.com`, `xai` `accounts.x.ai`, `kimi-coding` `www.kimi.com`, `github-copilot` `github.com`).
Any other `url` shows as plain selectable text (`[data-id=sign-in-url]`), no link and no Copy, under a quiet warning with an alert icon (`[data-id=sign-in-unknown]`): “This sign-in page isn’t one SLICC knows. Check the address before you go there.”; the code and its Copy stay.
The code and link go once the account is no longer `signing-in`.

**Sign in or key.** An account with `auth: 'oauth'` and `secret: 'api-key'` signs in or takes a key: its primary action signs in, calling `connect(id, undefined, undefined, { method: 'sign-in' })` within the click.
Under it a quiet link-style button, **Use an API key instead** (`button.swc-Link[data-action="use-key"]`, aligned with the row's text, underlined in LinkText in forced colors), opens the key form without Cancel and focuses its field, and **Sign in instead** (`data-action="use-sign-in"`) under the form closes it and refocuses the sign-in button; it is hidden while the key's connect is pending.
Its key goes to `vault.put` as for any `store: 'vault'` account (or as the `secret` without one), then to `connect(id, undefined, fields, { method: 'key' })`, and it never reads “Signing in…” meanwhile.
Disconnect and Remove delete its key record first, as for any vault-backed key.
Every other account calls `connect` without `options`.

**Keys and fields.** An `api-key` account asks for its `secret`: “{provider} API key”, or “{provider} token” for `secret: 'token'`; `expired` reads **API key rejected** or **Token rejected**.
An account with `fields` (`{ name, label, required?, placeholder?, help?, customBase?, options?, value? }`) shows a labelled input for each, with its `placeholder`, current `value` and `help` as a line under it, and the values go to `connect(id, secret?, fields)`; the key field above gets a visible `sp-field-label` too ("Amazon Bedrock API key"), and both span the form.
The plain inputs' border is `--swc-neutral-visual-color`, 3:1 against the page.
A field with `options` (`{ value, label }`) is an `sp-picker[data-account-field]` labelled by an `sp-field-label` (clicking it focuses the picker), `aria-required` when required, its `help` under it and in its `description` slot, and, when refused, `invalid` with “Select a {label}.” in that slot and under it without a second icon; it starts on the current `value` (else the first option) and never holds back Connect, since it always has a choice.
An empty `options` list is a disabled picker reading “None available”, never a free-text input, with “Nothing to choose from yet. You can connect without it.” under it (`[data-empty]`), and doesn't hold up Save even when `required`.
Connecting keeps the chosen values as the fields' `value` and shows the chosen options' labels in the row (“API key · Europe (Frankfurt)”).
A field with `vaultSetting` fills that vault setting: the first save puts the key with `settings` holding every such field with a value (a `customBase` field only when it is a bare name, such as an Azure resource; an `https:` or `http:` one goes through `endpoints`).
Once the key's record is live and the vault port has `settings` (and `put`), the key may be left empty, so **Connect** waits only for the required fields, and an edit sends the full object through `vault.settings(name, 'model', settings)` before the endpoint change and `connect`.
A refusal shows on the field it names (its `vaultSetting`, name or label), else on the key or the form, and stops before `connect`; when a keyless edit fails after its `settings` call, the previous settings are put back. Records saved without settings keep working until saved again.

**Keys in the vault.** With `vault.enter` and `valueFrame`, a `store: 'vault'` account's key form (`form.key[data-store=vault]`) has no key field: **Next** (`data-action="enter-key"`, or Enter in a field) checks its fields (and confirms an MCP server's URL), then opens `vault.enter({ name, kind: 'model', provider, settings })` (or `{ name, kind: 'mcp', server }`), with `replace: true` when the record exists, so the vault checks the settings, and shows the vault's own field (`[data-entry] slicc-vault-value`) with **Back** (`data-action="back-key"`); the frame's `done` registers the endpoints and connects as below, and a refusal at `enter` shows on the field it names.
An account without fields opens the field at once, and Back then leaves the form.
A kept key whose settings can change alone also offers **Save settings** (`data-action="save"`), which sends only `settings`; a `keyOptional` account without a record offers **Connect without a key** there instead, and the hint adds “Or connect without one.”.
While the vault is away, the form says "Waiting for the vault" and Next stays disabled; with `enter` it never shows a key input, and an open field stays.
Leaving the form, a change of vault and removing the element cancel the open request.
Without `enter`, a `store: 'vault'` account keeps its key in the vault when the port has `put`: the masked key field (with Secrets' value rules) goes to `vault.put(name, key, undefined, { kind: 'model', provider: account.id })` (or `{ kind: 'mcp', server }` for `mcp:<server>` accounts, named `MCP_<SERVER>_TOKEN`; model records use pi-ai's environment-variable name), then `connect(id)` runs without the secret; a connected one says “Key kept in the vault”, “Token kept in the vault” or “Kept in the vault”, and Disconnect removes the record first.
Without `store: 'vault'`, or without a `vault` port, the key goes to `connect(id, secret)`; with `store: 'vault'` and a vault port that can't take a key (neither `put` nor `enter` with `valueFrame`), a typed key is refused (“The vault can’t store this key. Update the vault, then try again.”) and never reaches `connect`, on provider and MCP token rows alike.

**MCP servers.** Accounts with `group: 'mcp'` get their own **MCP servers** heading (`.accounts[data-group=mcp]`).
An MCP server with `auth: 'oauth'` signs in in a pop-up: its button reads **Sign in**, and it reads **Needs sign-in** when `disconnected` and **Sign-in expired** when `expired`.
With `settings.addServer` the heading shows even with no servers, and **Add server** (`data-action="add-server"`) opens a form (`form[data-form=add-server]`) with Name and URL (`input[data-server-field=name|url]`), **Uses a token** (`sp-switch[data-server-field=token]`, its help line `[data-token-help]` only while on), **Add** (`data-action="save"`) and Cancel (`data-action="cancel"`).
The page checks only the obvious, on the field (`[data-problem=name|url]`, focused): an empty field, a name outside letters, digits, `_` and `-`, a URL that isn't `https:`.
Then it calls `addServer(name, { url })`, or `{ url, token: true }`: Add is pending and Cancel disabled until the answer; a refusal keeps what was typed and shows in the form (`code: 'url-secret'` on the URL field, invalid and focused, as “This URL contains a secret. Remove it, turn on Uses a token, and paste the token when you connect.”; any other or no `code` as `reason` with a capital first letter in `[data-problem=form]`, and a rejection there in `failureText`'s words); `{ ok: true }` closes and resets it.
The row comes with the `accounts` event, never from the answer. There is no edit: remove and add again.
With `settings.removeServer` every MCP row except a plugin's adds **Remove** (`data-action="remove-server"`, a quiet delete icon named “Remove {server}”), which asks “Remove {server}?” (“Its token is deleted from the vault. Agents can’t use it any more.”, “Its sign-in is deleted…” for OAuth, only “Agents can’t use it any more.” when the vault holds no record for it) with a destructive **Remove** and Cancel focused.
It calls `removeServer(id)` first, since the agent decides: `{ ok: false, reason }` (capitalized) or a rejection shows in the row (`.failure`) and leaves the row, the vault, the registration and the `slicc-spectrum.mcp-endpoints` entry as they were.
Only after `{ ok: true }` does it remove the row's vault records (`MCP_<SERVER>_TOKEN` on a token row, plus any live `mcp` record of that server, which a disabled or refused row can still hold), take back the page's registration or, with none, the URL of a token it held that isn't a pin, and drop the `slicc-spectrum.mcp-endpoints` entry; if the vault refuses to take the URL back, the entry keeps it, so removing the server again after adding it takes it back.
It tries every step with what the row held when Remove was confirmed, and a failure shows below the rows (`[data-failure=servers]`), naming what stayed (“sign-in” for “token” on an OAuth row): “{server} is removed, but its token stayed in the vault.” and “Open Secrets to remove it.”, or “Unlock the vault, then remove it under Secrets.” when locked; a URL reads “the vault kept its URL”, both read “its token and URL stayed in the vault”, and either ends “Add the server and remove it again.” (after “Unlock the vault, then” when locked), since Secrets can't remove a URL.
The row reads **Removing…** with its buttons disabled until an `accounts` event no longer lists it.
`Account.state` shows on MCP rows in words, after **Token rejected** and **Sign-in expired**: `connecting` **Connecting…**, `needs-secret` **Needs a token**, `needs-auth` **Needs sign-in**, `failed` **Couldn’t connect**, `disabled` **Disabled**, `refused` **Refused**, `connected` as `status`, and no `state` by `status` alone.
A row with `auth: 'local'`, `state: 'disabled'` or `state: 'refused'` offers neither Connect, Disconnect nor the moved note, whatever its `status`; a failed token or OAuth row keeps Connect, which is how a new token gets in.
A refused row shows its reason from `settings.refusals()` with a capital first letter (`[data-refusal]`, read again on every `accounts` event while refused), or “This entry was refused. Remove it and add it again here.” when the method is missing, fails or has no entry for it, in the host's place (after the host when it has one).
A server from an Agent Plugin (`Account.origin`, `{ kind: 'plugin', name }`) says “From the plugin {name}” after its host (`[data-origin=plugin]`), before “Kept in the vault”, and is read-only: no Remove (no account with a plugin origin has one), and it edits no MCP entry.
A plugin's `disabled` server reads **Off** and offers **Turn on** (`data-action="enable-server"`, “Turn on {server}”), which calls `connect(id)` with no secret, fields or options; the button is pending while the call runs, the row doesn't read **Signing in…** until it ends, a rejection shows in the row, and once on the row moves through the usual states.
In any other state a plugin row offers **Turn off** (`data-action="disable-server"`, “Turn off {server}”) after the row's own action, in place of Disconnect, so it never shows both; it calls `disconnect(id)` at once, no confirm, leaves vault records and registration alone (it can be turned on again), cancels a sign-in first, and closes the row's open token form and clears its failure.
A `disabled` row without a plugin origin (an `mcp.json` entry that is off) reads **Disabled**, with no action.
An MCP row's button with no Remove beside it sits flush right, where the other rows' actions end.

**MCP endpoints.** An `mcp:<server>` account with an `https:` `url`, when the `vault` port has `endpoints`, asks before its token is saved: “Connect to {url}?”, “SLICC sends this token only to {url}.”, **Connect** with Cancel focused; then the token goes to `vault.put`, the URL to `vault.endpoints({ add: { mcp: [{ server, url }] } })` and the account to `connect`; a refusal shows on the token field and stops.
The page keeps its own registrations (server and URL, not secret) in `localStorage` under `slicc-spectrum.mcp-endpoints`, written after a successful add or change and cleared after Disconnect takes the URL back.
When the account's `url` differs from that registration, or, with none, from a first-use pin (the record's `url` while `SecretView.pinned` is `true`; a bridge's loopback `url` without `pinned` never counts), the row adds **Reconnect** (`data-action=reconnect-mcp`) and “The server moved to {url}. Reconnect to send the token there.” (`[data-notice=moved]`); after the same confirm, one `endpoints` call removes the old registration (none for a pin) and adds the new, then `connect` runs.
Disconnect takes the URL back after removing the token.
Settings registers MCP URLs itself, never through the agent.

**Providers.** With `providers()`, Accounts lists only the added providers (`.accounts[data-group=providers]`), connected first, then expired, signing in and not connected; each row adds **Remove** (`data-action="remove-account"`, a quiet delete icon named “Remove {provider}”) when the port has `remove`.
It asks “Remove {provider}?” (“Its key is deleted from the vault. Models from it stop working.”, “Its sign-in is deleted from the vault…” for OAuth, and only “Models from it stop working.” for a local one, for a key not stored in the vault, and for a vaulted key when the vault port has no `remove`) with a destructive **Remove** and Cancel focused, then runs `vault.remove(vaultName, 'model')` for a vaulted key and `settings.remove(id)`, stopping with the vault's error inline when it refuses; Disconnect removes the same record and keeps the row.
Before the row goes, Remove closes its tooltip and waits for it, since a Gen2 `swc-tooltip` that updates after its row is removed throws (`getRootNode().getElementById is not a function`).
An account with `blocked: 'cors-free-transport'` (set while the current transport can't reach it) says “Needs the SLICC extension or CLI, because the browser blocks direct requests to it.” under its row (`.notes [data-notice][data-blocked]`) with an inline **Set up** link (`data-action="setup-network"`) that sends `show-surface` `{ id: 'network', section: 'whole' }`, opening Network at Reach every site.
Its Connect, Reconnect and Save are disabled, and a connected one keeps its key and identity, reads **Unreachable** (a notice light with the word) and keeps Disconnect and Remove; when `blocked` clears (on `accounts` and `providers` events) all of that goes; `needs` alone shows nothing.
**Add a provider** (`data-action="add-provider"`, a quiet button under the list) opens a modal picker (`dialog.picker[data-picker=pick]`): **Search providers** filters `providers()`, in their order, by every word of the name, id and description.
Each row (`.option[data-provider][data-auth][role=option]`) shows the name, `description` and a hint (API key, Sign in, Endpoint and key, On this device) and, while `blocked`, “Needs the SLICC extension or CLI” with **Set up** (`.option[data-blocked]`); added providers read **Added**; added and blocked ones can't be picked by click, Enter or Space (`aria-disabled`; arrows still reach them and Tab reaches Set up); no match reads “No provider matches “{q}”.”.
Down arrow moves from the search to the rows, Up, Down, Home and End walk them, typing returns to the search, Enter or Space picks, Enter in the search picks the first match that isn't added, and Escape closes and refocuses **Add a provider**.
Picking one opens **Add {name}** (`dialog.picker[data-picker=connect]`, `.step[data-step=<auth>]`), with **Back** to the list:

- `api-key` and `fields` get the key form (the vault form when there is one, `vault.put(vaultName ?? recordName, key, undefined, { kind: 'model', provider: id })`), with the provider's `fields` and **Get a key** (`data-action="get-key"`, `keyUrl` in a new tab); **Connect** stays disabled until the key and required fields are filled, and saved `value`s prefill and count as filled.
- With `keyOptional` the key field reads “{name} API key (optional)”, only the required fields count, and an empty key without a live record calls `connect(id, undefined, fields)` with nothing put, set or bound, even while the vault is locked or silent.
- A `customBase` field whose value is an `https:` or `http:` URL is bound to the key's record after its `put` and before `connect`, with `vault.endpoints({ add: { model: [{ name, url }] } })` (`name` is `vaultName ?? recordName`; without a record nothing is bound; a bare name isn't a URL); a refusal shows on that field and stops `connect`; a changed URL (against the field's `value`, else the one this page bound) is one call removing the old and adding the new, and a bare value only removes the old; a key saved where no record was live binds its URL afresh, since the vault dropped the old record's URLs with it.
- When the `endpoints` reply carries `insecure: true` (a private-network or tailnet `http:` URL), it asks “Connect to {url}?” (every changed `http:` URL off loopback, joined with “and”, else every changed URL) and “This key goes unencrypted over your local network.” before `connect`; Cancel takes the URL back, removes the key's record when this save created it, restores the previous settings after a keyless settings save (a refusal shows below the form), and connects nothing. A keyless connect binds nothing, so it never asks.
- A rejected `connect` reverses that `endpoints` call (a refused reversal shows on the field) and shows on the field it names as a whole word (or https, URL, port or userinfo); **Remove** leaves the URLs to `vault.remove`, which drops them with the record.
- `oauth` gets **Sign in** (`data-action="sign-in"`), which calls `connect(id)` within the click, then reads “Signing in…” with Cancel and the same window hints; `local` says “SLICC connects to {name} on this device.” and offers **Connect**.

A rejected `connect` shows inline and keeps the form and fields, clearing only the key; once the account is `connected`, the picker closes and focus lands on its row.

##### `<slicc-secrets>`

Settings › Secrets from the model's `vault`.
It never shows a value or a placeholder.
Value fields are `type=password` with no reveal toggle, read once on submit and cleared at once (on success, refusal, error, cancel, close and disconnect), and checked before the vault is called: under 8 UTF-8 bytes, CR, LF or NUL, or containing `fnox_proxy_` are refused in the vault's own wording.
Values go only to `vault.put` and are never kept on the element or put in an event.
Each action shows only when the port has its method.
The section's `data-vault` is `locked`, `unlocked` or `loading`.

**Head.** **Locked** or **Unlocked**; when `status.policy` marks a file `paused`, a second light (`[data-paused]`) "Paused: {file} is missing" ("Paused: {file} and 1 more are missing" for both); and the lock mode ("Unlocks automatically in this browser", "Unlocks with a passkey" or "Unlocks with a passphrase").
Locked, the vault's **Unlock** button (`slicc-vault-button[data-action=unlock]`); unlocked, **Lock** (`data-action="lock"`, with `lock`) and the vault's **Protect with a passkey** (lock `auto`) or **Change protection** button (`data-action="protect"`).
A status line (`[data-availability]`) says "Waiting for the vault" while `availability()` is `connecting` or `waiting` (or `status()` is `null` without it), and "Unlock the vault to continue" while `scrub.needed` and not `scrub.ready`.
A popup the browser blocked shows how to allow it (`[data-popup=blocked]`).

**Waiting requests** show under **Waiting for you** (`[data-request]`: the agent's `prompt` as plain text under "From the agent, not checked by SLICC:", capped at 200 characters, and "Expires in N min"), with **Enter value** (`data-action="answer"`, firing `value-request` with `{ id, vault }` for the `<slicc-value-request>` on the same vault) for `value` requests and **Cancel request** (`data-action="cancel-request"`); `oauth`, `jerk-seal`, `jerk` and `unseal` requests say what they ask for and offer Cancel request only.

**Forms.**

- **Add secret** (`data-action="add-secret"`, `[data-form=add]`): a name and a value; a name that exists asks before replacing. With `vault.enter` and `valueFrame`, a name and **Next** (`data-action="enter-value"`), which opens `vault.enter` (with `replace: true` after that question) and shows the vault's own field (`[data-form][data-entry] slicc-vault-value`); **Replace value** opens `vault.enter({ name, kind, provider | server, replace: true })` and that field at once. The frame's `done` closes the form and says it was saved (with the form's name when `done` carries none); Cancel, Escape, the frame's `escape`, another form and a change of vault cancel the request.
- **Import…** (`data-action="import"`, `[data-form=import]`): Bundle, KeePass or six, a file, an optional password, then a pick of candidates, all checked except the `refused` ones (disabled, with their reason), marked "Replaces a secret" when they exist, their suggested rules as untrusted text with a note that the file's rules aren't applied, and **Import N**, which sends `{ name, kind }` for a candidate of another `kind`; then "Imported N" and "Skipped NAME: reason" per skipped name, from `reasons`.
- **Export…** (`data-action="export"`, `[data-form=export]`): a passphrase twice, at least 8 bytes, behind a confirmation, downloaded as `slicc-secrets-<yyyy-mm-dd>.slicc-vault`, with "Last exported" or "Never exported" from `exportedAt`.

Saved shows "Saved NAME in the vault" (`[data-said]`).
Locked, every form (Add secret and Replace value without `vault.enter`, Import, Export; with it, the vault's field unlocks itself) says "Unlock the vault first" (`p[data-locked]`) next to the vault's small **Unlock** button (`slicc-vault-button[data-action=unlock]`) and disables its submit; once unlocked, the form stays open with what was typed and its submit enables.
Vault errors show their message: EACCES as "Unlock the vault first", EACCES with `cause: 'policy-paused'` as "Secrets are paused until the missing policy file is back", `cause: 'oauth-reauth-required'` as "Sign in again", `cause: 'oauth-refresh-failed'` as "Couldn't refresh this sign-in", `cause: 'config-entry'` as "This secret's [secrets] entry in /etc/fnox/config.toml needs its placeholder as its value", ENOTSUP as "This arrives with a later vault version", and EIO as "The vault couldn't finish that".

**The secrets**, sorted by name (`li[data-secret][data-state]`), show `[data-rules]`, `[data-exits]` (only when restricted), `[data-exec]` (any command, the listed commands, every bash), how often programs were given it today, `[data-source]`, `[data-used]` and `[data-expires]`.
The last argv in the "Revealed to programs…" line is capped at 120 characters with an ellipsis, while Activity keeps the full command; the allow-list and reveal lines aren't CSS-clamped.
A model record or MCP token no rule names reads “Used for” (`[data-used-for]`: model requests to its provider, or requests to its MCP server, by the agent) instead of where it's sent, with its account's state as its light in `.aside` beside the row actions, and shows its Provider (`[data-provider]`, the account's name) or Server (`[data-server]`).
Rows offer **Replace value** (`data-action="replace"`, for `settings`, `process` and `import:*` secrets that aren't sign-ins) and **Remove** (`data-action="remove"`, behind a confirmation, passing the secret's `kind`); removed ones, under **Removed**, offer **Restore** (`data-action="restore"`; ENOENT reads "Removed too long ago to restore").
An open **Removed** list (`details[data-removed]`) stays open across a layout switch.
With `backupReminder: 'due'`, an alert below the list (`[data-backup]`) offers **Export backup** (`data-action="export"`) and **Not now** (`data-action="dismiss-backup"`, with `dismissBackupReminder`).

**Rules SLICC refused** (`[data-refused]`) and where the rules live (`[data-policy]`) come next.
For each file in `status.policy` with `warnings`, a notice (`[data-policy-file]`, the file's path) "The vault skipped these entries in {file}" lists them (`[data-policy-warnings] li`, one per warning, untrusted text with control and bidi characters as chips; the first 5, then **Show N more**, `data-action="more-warnings"`); a file without warnings shows nothing.
Widened-rule notices aren't shown.

**Activity** (`ol.audit li[data-seq][data-type]`, with **Only reveals to programs**, `data-action="reveals"`, and **Show older**, `data-action="older"`):

- an entry with `uid` and `tag` both `null` reads "by you"; a `refresh` entry "Refreshed automatically" (with the sign-in it used);
- an `endpoints` entry (from the vault, no "by …") has one part per field it carries: `purged` "Removed custom model URLs an agent set, automatically: {provider name} at {host}, …. Only you can set a model URL now, in Settings › Accounts" (the name from `settings.accounts()`, else the id); `adopted` "Kept the MCP servers your tokens use, automatically: {server} at {host}, …"; `pinned` "{name} pinned to {host} automatically, on first use" with **Unpin** (`data-action=unpin`, the port's optional `unpin([name])`, disabled while locked, a failure in the row as `[data-error=unpin]` in the usual vault wording, hidden once a newer `unpinned` entry for that name is in the log); `unpinned` "{name} unpinned from {host}; the next use pins it again";
- an `mcp` entry "Sent to the MCP server SERVER at DOMAIN" with its request and exit, and a scrub-only one (`McpScrubEntry`: a call to a registered MCP server that carried no credential, only `server`, `uid` and `tag`) "Sent with no token to the MCP server SERVER", with no name before it;
- a `reveal` entry (a secret ask whose plaintext the user allowed) "Revealed to {argv} in {cwd}, allowed in a dialog", which counts as a reveal for **Only reveals to programs** and the secret's "Revealed to programs…" line; the argv, cwd and "by …" of `materialize` and `reveal` entries, and of that line, show control characters as chips, as the approval dialog does;
- a policy change of `[reveal] agent` "Programs an agent runs may no longer ask for a secret’s plaintext" (or "…may ask for a secret’s plaintext again, in a dialog each time");
- a `session` entry (a value handed to the kernel for a verified TLS session) "Sent over {HTTP/1.1, SMTP or Postgres} to {domain}:{port}, {trusted by public roots, or trusted by its pinned anchor}, through {exit}", with no trust part without a known `verifiedBy`, and an unknown protocol by its raw name;
- a policy entry lists its changes, its warning and, when accepted, how to change the file back, except that an entry with `absent` reads "{file} was removed. Secrets are paused until it’s back." and the accepted entry that ends its pause "{file} is back. Secrets are running again." ("Secrets stay paused until the other file is back." while the other is still missing), neither with the way back.

##### `<slicc-vault-button>`

Places `vault.button()`'s element (the vault's own button frame), posts its `config` (`ButtonConfig` plus `theme`) once the button is `ready`, and sets the frame's `color-scheme` to `theme` (or leaves it to the page) so the frame stays transparent.
It takes the reported `size` (with the focus-ring `inset` as negative margin) and `label` (as its title), moves focus to the control before or after it when the frame reports `focus` (`previous` or `next`), and fires `vault-popup` (bubbles, composed) with each `popup` event's `{ intent, state }`.
spectrum sends only the `unlock` and `protect` intents.
See [slicc-vault's button](https://github.com/ai-ecoverse/slicc-vault#the-button-buttonhtml).

##### `<slicc-vault-value>`

Places `vault.valueFrame(request)`'s element (the vault's [`value.html` frame](https://github.com/ai-ecoverse/slicc-vault#the-value-frame-valuehtml)) and, once it is `ready`, posts `{ type: 'slicc-vault', v: 1, op: 'value', request, config }` with a `ValueConfig` (`theme`, `dir`, `lang`, `scale`); it posts again when `config` changes, mounts a new frame when `vault` or `request` changes, and sets the frame's `color-scheme` to `theme`.
From `size` it takes the height, at most 480 px and `45dvh` (beyond which the frame scrolls), and gives the frame its own width, the `inset` (at most 4 px) as a negative margin above and below only, so the dialog never scrolls sideways; a non-finite value counts as 0.
It clips the frame to its own box (with room for the largest inset, 4 px, for the focus ring), so a frame can't paint over the command above it or the dialog's buttons.
On the frame's `focus` event it moves focus to the control after or before the frame (`next` or `previous`), within its `<dialog>`, wrapping around; `focus()` posts `{ op: 'focus' }` (focusing the frame's first control) as soon as the frame is `ready`.
It fires `vault-value` (bubbles, composed) with each `done`, `gone`, `error` and `escape`; the detail holds only `event`, `request`, `state`, `code`, `message`, `name`, `placeholder` and `record` (each when a string), so anything else the frame sends goes no further.

##### `<slicc-value-request>`

For older `value` requests only, until bios stops sending them; `ask` requests show in `<slicc-approvals>`.

The vault's waiting `value` requests (`fnox set` on a terminal) as a modal dialog, one at a time, oldest first, with "N more waiting"; `<slicc-app>` mounts it.
`dialog[data-request]`: "Enter a value for NAME" (a Name field when the request has none), who asks, as on the Settings card ("docs-pass asks for NAME", or "A program running as uid N asks for NAME"), the prompt under "From the agent, not checked by SLICC:", a masked value field with Settings › Secrets' rules, "Expires in N min", and **Later** (`data-action="later"`, or Escape: closes, the request stays in Settings › Secrets, whose **Enter value** reopens it), **Cancel request** (`data-action="cancel-request"`, with `cancel`) and **Save** (`data-action="save"`, `put(name, value, request.id)`, with `put`).
Locked, it shows the vault's Unlock button and disables Save.
It closes, clearing the field, when the request leaves `waiting` or while the vault is away.

##### `<slicc-updates>`

Install / Update, also through View and the rails, in sections under one `h2` each: Components (`section[data-section="components"]`), Optional packages and Your packages.
Each row (`article[data-id]` for a component, `li[data-id]` for a package) has its `h3` title on one line (cut with "…") and state light, then a status line, failures with Retry, and its action buttons; one hairline divides rows.
The Components heading says once when they were last checked, by the oldest check ("Checked 4 Dec 2026, 21:03", in a `time`), or "Not checked yet"; while every component is starting it says neither.
A current component (the certified version, up to date) shows no light, so only rows that need a look have one.
The page hint shows only while updates aren't connected or the agent is preparing.

**Status line and progress.** The status line (`.line`) holds the version (a package's version, size and requirements), its release or npm link and **Install log** (`button[data-action="log"]`, a small chevron, `aria-expanded`, `aria-controls` naming the `pre#log:item:<id>` or `pre#log:package:<id>` it opens under the line), which stays open across a layout switch.
While the row runs, its progress bar (value label at its side) covers that line, Install log beside it, so rows keep their height; while an action runs the row keeps its buttons, the pressed one pending and the others disabled.
One bar serves update and package rows: 0–50% while downloading, 50–100% while linking (`value` against `max-value="100"`), never going back while the row runs (not when pnpm's total grows, nor when progress drops out between passes).
While a download reports `bytes` with a total above 0, the first half fills by bytes and the label reads "10.0 MB of 40.0 MB"; otherwise, and always while linking, it shows the phase's "n of m"; the bar starts at 0 again once the row settles.

**Release notes.** A row with a pending version change (`from → to`, or a package's `version → offered`) and release notes shows a What’s new disclosure after the row's actions (in package rows, after the command chips), `details[data-releases]` with `summary[data-action="whats-new"]`, which stays open across a layout switch.
It lists every release after the installed version up to the new one, newest first, each `.release[data-version]` with its version linking to the release page (`a[data-action="release-notes"]`, named "Kernel 1.13.0 release notes").
Only the newest (`.release[data-newest]`) shows its notes; each older one is a collapsed `details.release` with `summary[data-action="release"]` (the same chevron, version link and badge across the row, named "Kernel 1.12.2 notes, certified"), opening to its notes indented under its title and staying open across a layout switch; an older release without notes is a plain header.
Notes render as strict markdown (`markdown(text, { strict: true })`: raw HTML tags dropped with their text kept, only `https:` links stay links, an image becomes a link with its alt text, so nothing loads; headings one level under the release's, through `level`).
Notes over 8 KB (8,192 characters) per release are cut at the last line break before that, with "…" and a Read the full notes link (`[data-cut]`, "Read the full notes for Kernel 1.13.0"); a release whose `url` isn't `https:` shows its version as plain text.
The `<!-- cert-verify -->` block is dropped, and a block starting with "certified" shows as a subtle Certified badge (`[data-certified]`) only for ai-ecoverse releases (`url` `https://github.com/ai-ecoverse/<repo>/releases/…`) whose block names the same package and version (`certified <pkg>@<version>`, the package checked on package rows); any other cert block is dropped without a badge, and so is a heading line naming the version.
Without notes in the range there is no disclosure.
An up-to-date row links its installed release with Release notes next to the version; an installed optional package without one links its npm page (`a[data-action="npm-page"]`, "npm page for Biome 2.2.4"), built from the package name alone as `https://www.npmjs.com/package/<name>` with each part of a scoped name encoded, never from npm's homepage or repository.
Pins and additions in Your packages show no link; every link opens in a new tab.

**At boot** it opens until the agent is ready without failures, unless the port's `opensAtBoot()` returns `false` (an installed agent that's only starting): then a reload leaves the chat in front, the header's update status reads "Starting", the panel opens only for a failure, and a boot panel restored from the layout closes as soon as nothing has failed.
Background updates stay in the header's update status; new failures reopen the panel, and after a reload into a boot that isn't ready, such a panel closes once the agent is ready.
Every automatic close is saved to the layout.

**Optional packages.** When the port offers packages, they list below as compact rows without a caption ("No optional packages are offered right now." with none), each with its state, version, size, requirements, commands, progress, errors and Install log; packages never count in the header or keep the panel open at boot.
A package's description spans the row under its title and buttons, clamped to two lines at every width, and the row's buttons carry it as their accessible description (`ariaDescribedByElements`), so it can always be read in full.
While npm hasn't answered (`registry: 'checking'`) the description reads "Checking npm…"; when npm can't be reached (`registry: 'unreachable'`) there is no description line, since the section hint says it once (`li[data-registry]`).
Such a row has no Install and no light, an installed one keeps its version, Remove, npm page and Install log, `retry` is never shown on it, an uninstalled one shows only its label, and no row with `registry` describes its buttons.
With an unreachable row, the section hint reads "Couldn’t reach npm, so versions and sizes aren’t shown." with one secondary **Retry** (`data-action="retry-registry"`, "Retry reaching npm", only with `refreshPackages`); while it runs the hint reads "Checking npm…" and Retry is pending; if npm still can't be reached, the hint comes back and a polite live region (`[data-still]`) says "Still couldn’t reach npm." once. Retry keeps focus while it stays, and hands it to the Optional packages heading when it goes while focused.
A row with `withheld` reads "Not offered: <reason>." under its description (`[data-withheld]`, subdued, capped at 200 characters) and never shows Install or Update (an outdated withheld row reads Installed with its installed version).
A row with `newer` offers its older `offered` version and says why the latest isn't offered in the same line (`[data-newer]`), "0.26.0 isn’t offered yet: needs slicc-kernel 1.48.0 or newer."; with both, only `withheld` shows.

**Developer mode and betas.** With `setDeveloper`, a row's `npm` check shows under its version: "npm: no newer release", "Checking npm…", its `reason` when the check failed (the light stays), "{installed} (certified) · {latest} on npm, not offered: {reason}" (a certified update keeps its target, "6.6.0 (certified) → 6.7.0 · …", as does a beta row, "6.13.5 beta · certified 6.6.0 → 6.7.0"), or, when `offered`, "{installed} (certified) · {latest} on npm, not certified" with "12 packages change in /opt/agent." (the folder from the label; "1 package changes …"), then "@slicc/kernel-bridge and @slicc/vault stay at their certified versions." for `gated` ("… stays at its certified version." for one) and **Install beta**; `article[data-npm]` is the state.
A row with `beta` has a notice **Beta** badge by its name (`[data-beta]`), a notice "Beta installed" light while `current` or `installed` (no light means the certified version only; Ready to apply, Failed and the running states keep their words), reads "{version} beta · certified {certified}" and offers **Back to certified**; Install beta shows only while `npm` is `offered`, and What’s new then covers the releases up to npm's `latest`, so an offered beta lists its own notes.
Install beta and Back to certified are secondary buttons calling `act`; without `setDeveloper` (a mirrored port) neither shows.
bios sets these on the agent row only.

**Your packages.** Packages the user added with pnpm in `/opt/user`, or pinned, show in their own section below, under "Packages you added with pnpm in /opt/user. SLICC’s updates keep them until you remove them." (plus "Pinned versions stay until you unpin them." while a row offers `unpin`), with a neutral Pinned light (a hold, not a success) or a positive Added light, their version against SLICC's, and Unpin or Remove.

##### `<slicc-memory>`

What agents remember, grouped by section: search, filter by scope and tag, expand, edit, add and forget.
The scope picker starts on **Everyone** (`*`), which lists every memory with its scope on it (`.scope[data-scope]`); the shared scope (`id: 'global'`, or an ungrouped scope with `name: 'global'`) reads **Shared** whatever the port calls it, and the cones and roles follow.
The count (“N of M memories”) counts the memories in the picked scope.
With a search or tag filter that hides everything it says “No memories match.”, otherwise “No memories yet.”, “No shared memories yet.” or “No memories for {scope} yet.”
Each memory is a row (`li.row[data-id]`, divided from the next by one straight, square-ended `--swc-border-width-100` hairline in the neutral border colour that spans the row, even where the hover fill is rounded) with one structure open or closed: the title line (`.head`, the disclosure button) keeps its chevron, title and marks in place, and the text below (`.content`) shows two whole lines closed (the clamp leaves room for one paragraph gap, so a second paragraph's first line is never half cut) and grows into the full text in place when open, so opening only adds height below.
It stays open across a layout switch; open rows (`data-open`) take no fill, so nothing reads as selected, and the chevron turns down; height and chevron move like Spectrum's accordion (`--swc-animation-duration-100`, ease in and out), not at all under `prefers-reduced-motion`; a click on a closed row's text opens it too.
An open row ends in an action row: first its tag and scope in words next to their icons (`.meta [data-label=tag]`, `[data-label=scope]`, such as “Project” and “harbor only”), since touch has no tooltips, while its title-line tag and scope icons are hidden (`visibility: hidden`, so the title keeps its place); then at the trailing end **Edit** and **Forget** (`data-action="edit"`, `data-action="forget"`), Forget in the negative content colour and asking first with the destructive confirm.
At the end of the title line, small icons (`.mark`, `role="img"` with an `aria-label` and a tooltip) carry the metadata: the tag (`.tag[data-tag]`: User a file with a person, Feedback a comment, Project a briefcase), “From MEMORY.md” for free text outside an entry (`.from`), and under Everyone the scope (`.scope[data-scope]`: Shared a group of people, a cone a person, a role a person with a gear, labelled “Shared” or “{name} only”).
The tag is left out where the list already says it: under a section heading that names it (Projects, User, Feedback) and while the tag filter picks it.
Below 560 px of panel width, the search takes its own line over the two pickers.
The search field is the shared one from `search.ts` (`sp-search[data-action=search]`), as in Files.

##### `<slicc-monitor>`

The live monitor: vitals (`.vital[data-id]`), each a meter when it has a `ratio` (budget, fullest context) and otherwise a value, with its unit and delta on one line and a sparkline from its `series` (spend, active agents, processes, process memory).
Each card keeps its place whatever it shows: the value line never wraps (a unit or delta that doesn't fit is left out whole, staying in the line's `title` and text; a vital's optional `hint` replaces that tooltip, such as the exact reset time behind "resets in 4 days"), a card without a `series` keeps the sparkline's room, a meter keeps its description's line, and a card alone on the last row spans it, so short and long values, 0% and 100%, and missing data move nothing.
A vital with a `provider` (the budget) is headed by that provider and its `window`, "Adobe weekly" or "SuperGrok weekly", instead of its `label`, named as in the tray; a card too narrow for the window (under 119 px of content, a 420 phone, or under 126 px for "monthly") shows only the provider, "SuperGrok", and its `title` names both, "SuperGrok weekly, resets in 4 days".
Then alerts (an alert's optional `command` shows after its detail, led by its `commandLabel` or "Run", as unwrapped code with **Copy**, `[data-command]`, `data-action="copy-command"`), and the sections: the agent's Tasks, Processes and Recent problems, then terminals, tabs, pending changes and tray followers; cones and sprinkles have their own panels, and any other section an agent sends renders the same way.
Each section (`li.section[data-id]`) shows its count and an attention badge, and opens its surface with **Open** where one exists (`agents`, `terminals` and `processes` → terminal, `tabs`, `changes`); counts line up in one column with or without **Open**, and a section without rows keeps its name in line.
A section with rows expands with its toggle (`.toggle`, `aria-expanded`; `data-open` on the section): collapsed by default, expanded while a row is `warn` or `error`, until the user toggles it; that choice holds for every view on the same model.
Each row (`li.row[data-status]`, `data-id` from the row's `id`) shows a status light (blue active, gray idle, orange warn, red error, the status spoken), the name, the meta line and its badges, indented by `depth` (`data-depth`, up to 6).

##### `<slicc-freezer>`

Every conversation in the session, from `frozen()`: cones, scoops and agent runs, as a flat list on the panel layer, with no cards, badges or status lights.
Live rows come first under a **Live** heading, then the rest, newest first, under **Frozen** (`section[data-section]`, each named by its heading).
A row is two lines, so all rows have the same height: the title in bold, then one subdued meta line (`[data-meta]` parts joined by " · "): the kind for a scoop (**Scoop**) or agent run (**Agent run**), how long ago it froze, the message count and "thawed as {name}"; each line ellipsizes, and a cut title carries its full text as a `title`. A row without a title shows its cone's name.
Its actions are quiet icon buttons on the title line, always visible, each named and tipped with its verb and the row's name: a live row offers **Open** (open-in icon), which selects that agent; a stopped one **Thaw** (play icon) and **Remove** (delete icon), which deletes its working folders after a confirmation.
A thawed scoop or agent run keeps its row, which says what it was thawed as.
**Delete cone**, in the agents list (or <kbd>Delete</kbd> on a cone's row) and the header's cone picker, stops a cone after a confirmation; `/freeze` does it at once; either way its conversation stays here, and a row without a `kind` counts as a cone.
A row with `v6: true` came from SLICC 6 and carries `data-v6`; it looks like any other row.
With no rows while the agent port's `starting()` returns a line, the bar reads "Starting…" instead of a count and the list says "Conversations show up here once the agent starts." (`[data-empty="starting"]`, after an indeterminate progress circle) instead of "No conversations yet."

**Import from SLICC 6.** When the agent port has `importProfile` and `importCancel` and the page is neither watch-only nor a guest seat, the bar's first row offers **Import from SLICC 6** with an import icon (`data-action="import-v6"`), shortened to **Import** when the Freezer is narrower than 26rem (its accessible name and tooltip always say "Import from SLICC 6"), which picks a `.zip`; dropping a zip on the Freezer (a "Drop to import" dropzone while dragging) does the same.
A zip is a `.zip` name or an `application/zip` or `application/x-zip-compressed` type; deeper checks are the preview's. Anything else shows an inline error under the bar (`data-error="not-zip"`, a polite status), "That’s not a SLICC 6 export. Use the .zip from Export for SLICC 7.", cleared by the next drop or pick or its dismiss button (`data-action="dismiss-not-zip"`, which refocuses Import).
Either opens `<slicc-freezer-import>`, a modal (`dialog[data-import]` set to `checking`, `preview`, `importing`, `done` or `failed`): `importProfile(file, { preview: true })` runs behind a progress circle and "Checking the profile…"; then **Import from SLICC 6?** shows the agent's `text`, a summary (cones, scoops, frozen, skills, crons, webhooks, size; one row when wide, four equal columns when narrow, so no cell sits alone) and its notes (`[data-note]`, every note's text starting at the same edge): "You imported this export on {day}." when `already` is set, "Sign in again in Settings: {providers}." (named by their accounts), a **Warning:** with an icon for credential-like files, which are imported for review (their zip paths as code; more than three fold under a quiet chevron), and a muted "Not imported: {n} mounted folders." behind a folder icon.
**Import** (`data-action="import-confirm"`, **Import again** with `again: true` after an earlier import) runs it with a progress bar from the `importing` event, announced only when it starts and ends; **Done** (`data-action="import-done"`), after "Imported {n} cones." and the report path with **Copy** (`data-action="copy-report"`), closes it and focuses the first imported row.
A rejection shows the error card with its sentence (a check without a `preview`: "Couldn’t read this export. Try another zip."), **Try again** (`data-action="import-retry"`, picks again) and **Close**; **Cancel** or <kbd>Escape</kbd> while checking or importing calls `importCancel`.

##### `<slicc-sprinkle>`

A SLICC sprinkle (`.shtml`), as a panel or, with `inline`, as a dip in the chat that grows to fit, even when it loads out of view (the frame measures itself on load, after icons and fonts arrive, and on every resize).
A dip has a tab-like handle: drag it into the dock (or onto a rail, or use its open-as-panel button, `data-action="detach-sprinkle"`, an extra-small action button whose tap target pads out to 24 × 24 px on a coarse pointer) and it lives on as a sprinkle panel, with a note in the chat where it was and **Show** (`data-action="show-sprinkle"`) to bring the panel forward; which dips are out is saved in `slicc-ui.dips`.
It runs in a sandboxed frame (`allow-scripts allow-forms`) with SLICC's sprinkle theme (the `--s2-*` tokens and `.sprinkle-*` classes), the app's fonts, and Lucide icons (`<i data-lucide>`, `LucideIcons.render()`).
It talks back through `slicc.lick({ action, data })`, which reaches the owning cone as a `sprinkle` lick; when the port has `call`, it reads files, keeps state and runs its own `cgi-bin/` scripts (see [Sprinkle bridge](#sprinkle-bridge)); when the port has `frameOpen`, it shows web pages beside it (see [Page frames](#page-frames)).
Panel sprinkles sit at the top of the right rail with their Lucide icon.
On a guest's page (the model's `seat` set), every sprinkle, inline or panel, is view only: its frame is inert, it says "View only on this device", its licks and `setState` calls go nowhere, and its `cgi-bin/` answers every request with a `403`.

##### `<slicc-dip>`

A dip the agent wrote: a ` ```shtml ` (or `~~~shtml`) fenced block in an assistant message renders in its place as a card when the `sprinkles` port has `dip` and the message's cone is known; otherwise it stays a code block.
The block is an HTML fragment, wrapped in a page whose `<body>` has `sprinkle-inline`, or a whole page (starting with `<!DOCTYPE` or `<html>`); its `<title>` names the frame, "Dip" without one.

**Sandbox.** It runs in the same sandboxed frame as a sprinkle (`allow-scripts allow-forms`, an opaque origin, so it reaches neither the page, the vault nor other sprinkles), nested in a wrapper frame the app writes (also `allow-scripts allow-forms`, its own opaque origin, a colour scheme of only `light` or `dark`) that relays messages between card and page.
It gets the sprinkle theme, the app's fonts and Lucide icons, plus dip styles for bare buttons, inputs, selects, canvases and marks, and grows to fit up to 1,600 px, scrolling inside past that; one card per block (`data-dip` is its index).
A dip gets the fonts once per frame and up to 64 icon names per request (the first 64, before duplicates are dropped, each at most 64 characters), 256 requests per frame: the wrapper passes the page a new request with only those names and drops requests past 256, and the page checks both again; the last reported heights are kept for 128 cards, so a card that renders again starts at its size.

**Licks and the gesture gate.** `slicc.lick({ action, data })`, and a click on any `[data-action]` element (with `data-action-data` parsed as JSON when it is), go to `dip({ agentId, messageId, index }, { action, data })`: the cone that wrote the message gets it as a lick, and the frame's `target` is ignored.
A lick goes through only while the card's wrapper has transient user activation, which only a click or key press in that card gives it (input in the composer, another dip or a sprinkle doesn't, and neither does moving focus into the card), and at most one per 500 ms; a lick on load, from a timer, after input elsewhere, sent past the wrapper straight to the page, or within 500 ms of the last is dropped.
What remains: the activation lasts a few seconds (about 5 s in Chrome), so a script in the card can lick again within that window, once per 500 ms; it isn't one lick per gesture.
With `dipCall`, `slicc.getState()` and `setState()` keep state per block, so a reloaded transcript re-renders the card with it; a dip never reads files (`readFile` and `exists` reject with "A dip can't read files.") and its `cgi-bin/` answers `404`.
A dip is inert and sends nothing in a read-only transcript, a watch-only follower and a guest seat (which also say "View only on this device"), and its `setState` rejects with `read-only`.

**Which blocks count.** `index` counts the message's ` ```shtml `, ` ```shtml=composer ` and ` ```shtml=toolbar ` blocks from 0 across its text parts, in document order, one sequence whatever their surface (blocks in lists and quotes too; one inside a longer fence isn't a block).
Each text part is parsed whole, with `fromMarkdown(text, options)` and the GFM autolink literal, strikethrough (`singleTilde: false`), table and task list extensions in that order, and every `code` node whose `lang` is exactly `shtml`, `shtml=composer` or `shtml=toolbar` counts, closed or not, after its character references and backslash escapes are decoded (so ` ```&#115;html `, ` ```shtml&#61;toolbar `, ` ```shtml&equals;composer ` and ` ```shtml\=toolbar ` count, while a backslash before a letter, as in `s\html=composer`, escapes nothing); any other `shtml=…`, such as `shtml=Composer` or `shtml=sidebar`, is a code block and takes no index.
Only a block whose closing fence the parser reads becomes a card (a `codeFencedFence` token inside the code: a fence indented four spaces, behind a `>` outside a quote, shorter than the opening one or followed by text doesn't close it; LF, CRLF and CR line endings all do); one cut off stays code.
`@ai-ecoverse/slicc-spectrum/dip-fences.json` is the corpus both sides test against: each case has a reply's text parts, its `count` of dip blocks and the `dips` that go live, each with its `index`, `surface` (`inline`, `composer` or `toolbar`) and `source`.
While the reply streams, a block shows as code until its closing fence arrives, then as an inert preview without state; it comes alive once the reply is `done`, and a `stopped` or `error` reply keeps every block as code.

###### Composer dips

A ` ```shtml=composer ` block is a dip that takes over the composer, for a question the agent wants answered before anything else.
It takes over only from the conversation's latest reply: while nothing but system messages (a notice, a compaction or an error) comes after that `done` reply, its last composer block replaces the composer's field (`swc-prompt-field` gets `hidden`; the draft, its attachments, the queue and the hold line stay) with a panel, `section.dip-ask[data-composer-dip]` (key `{agentId}/{messageId}/{index}`, named by the block's `<title>`, "Question" without one).
The panel has a header with a chat icon, the title and **Dismiss** (`swc-close-button[data-action="dismiss-dip"]`), over `<slicc-dip surface="composer">` (on the layer-2 background with a gray-200 border, the extra-large corner radius and the elevated drop shadow, all Spectrum tokens), with the same sandbox, bridge, state and lick gate as an inline dip, no border of its own, a body of `sprinkle-composer`, at most `min(50vh, 480px)`, scrolling inside past that.
The composer styles lay its body out as one column with a gap, a bare `<button>` as a full-width choice row (label bold, a `<small>` in it as a quieter line), `<h1>` to `<h3>` as the question and `<p>` as its detail; `.sprinkle-*` classes keep their look.
A lick from it goes to the cone like any dip's and gives the composer back at once; since the lick ends the reply's turn, the agent's answer (perhaps another composer dip) comes as a new reply.
**Dismiss**, or <kbd>Escape</kbd> in the panel or the frame (the frame posts `slicc-escape` on an Escape it doesn't prevent), gives the composer back without telling the agent, and is kept with the app (`slicc-ui.dips-away` in its storage, the last 256 keys), so a reload doesn't bring it back.
If focus was in the composer when the panel came, it moves into the frame, and back to the field when the panel goes.
While the panel is up the reply's suggested follow-up isn't offered.
In the transcript each composer block is a dashed line in its place (`.dip-place[data-dip][data-dip-surface="composer"][data-state]`, its title, then the state): `live` "In the composer", `away` "Dismissed" with **Show again** (`data-action="restore-dip"`, while its reply is still the latest), `sent` "Sent" once it licked, `past` "Asked in the composer" once anything else came after it, and `preview` "Opens in the composer when the reply is done" while the reply streams.
A read-only transcript, a watch-only follower and a guest seat have no composer to give, so the block is an inline dip there, view only, with the composer styles (`slicc-dip[surface="composer"]`).

###### Toolbar dips

A ` ```shtml=toolbar ` block is a dip that puts a button in the top bar right after the cone picker (`header > sp-picker + slicc-dip-toolbar`: `<slicc-dip-toolbar>` with `agent` the picked cone, its tools in `.tools[role="group"]` named "Tools from {cone}", after a divider): a quiet `swc-action-button[data-action="toolbar-dip"]` with `data-toolbar-dip` its key, its `<title>` ("Tools" without one) as accessible label and tooltip, and the [Lucide](https://lucide.dev/icons/) icon its `<link rel="icon" href="…">` names, as for a panel sprinkle (`sparkles` without one, or for a name that isn't 1 to 64 of `a-z`, `0-9` and `-`).
The top bar shows the toolbar dips of the cone its picker shows, from that cone's loaded conversation: every finished reply can add one, the newest block of each title wins, the four most recently added titles show, in the order their titles first came, and a new conversation starts with none.
Picking another cone swaps them, closing an open dropdown; each button and dropdown belong to one block (keyed by `{agentId}/{messageId}/{index}`, the stacked **Tools** dropdown by its cone), so a newer block with the same title, or another cone's, gets a fresh, closed dropdown and never an empty one; a lick still goes to the cone whose reply placed the block (`dip({ agentId, messageId, index })`), and a scoop's toolbar blocks stay in its chat as live inline dips with the menu styles, since the top bar belongs to cones.
A button opens a dropdown (`swc-popover[data-tool]`, `placement="bottom-start"`) holding `<slicc-dip surface="toolbar">` (`.tool-menu`, a body of `sprinkle-menu`, 300 px wide or the viewport less 32 px, at most `min(60vh, 520px)` tall) and **Remove from toolbar** (`data-action="remove-toolbar-dip"`); the frame mounts when the dropdown opens, so it reads its state again each time.
Below 1200 px, two or more share one button, **Tools** (`data-action="toolbar-dips"`, the `sparkles` icon, labelled "Tools from {cone}, {n}"), whose dropdown (`data-tool="all"`) stacks them in `.tool-stack` (320 px wide or the viewport less 32 px, at most `min(70vh, 600px)`, scrolling inside), each in a `section.tool-section[data-tool-menu]` under its icon, its title and **Remove** (`data-action="remove-toolbar-dip"`, "Remove {title} from the toolbar"); a single one keeps its own button. On tablets the View menu then drops its label, as on phones, so at 640 px the theme switch stays in view; the other controls keep their place and attributes.
The menu styles make a bare `<button>` a menu item (a `<i data-lucide>` in it a 16 px icon before the label, a `<small>` a quieter line), `<h1>` to `<h4>` a section heading, `<hr>` a divider and `<p>` a note.
A lick from it goes to the cone and closes the dropdown, like a menu; <kbd>Escape</kbd> in it, or a click outside, closes it too.
While a dropdown is open, and until it has finished closing, its button's tooltip stays shut (`disabled`), because a close the browser starts itself (<kbd>Escape</kbd> on the dropdown, a click outside) gives focus back to the button, and a tooltip shown in reply would call `showPopover()` inside that close, which Chrome refuses with an `InvalidStateError`.
The follow chip's tooltip does the same around its popover (`quietTip` and `wakeTip` in `popover-tip.ts`, on `swc-open` and `swc-after-close`); since those events bubble and are composed, these handlers, and the dropdown's own open, close and Remove handlers, act only on the popover's own events (`own`: `event.target` is the popover).
**Remove from toolbar** keeps that block's key with the composer's dismissals, and a later block with the same title shows again.
In a cone's transcript each toolbar block is a dashed line in its place (`data-dip-surface="toolbar"`): `live` "In the toolbar" with **Open** (`data-action="open-toolbar-dip"`, firing a bubbling `open-toolbar-dip` event, `{ key, agentId }`, on which `<slicc-app>` picks that cone if needed and opens the block's dropdown, or the Tools dropdown scrolled to it), `away` "Removed from the toolbar" with **Add back** (`data-action="restore-dip"`), `past` "No longer in the toolbar" once a newer one with its title, or four newer titles, took its place, and `preview` "Goes in the toolbar when the reply is done".
A read-only transcript, a watch-only follower, a guest seat and a frozen cone show it as an inline dip, view only, with the menu styles, and put nothing in the top bar.
Like inline dips, both need `dip` on the sprinkles port: without it, composer and toolbar blocks stay code blocks, nothing takes over the composer and the top bar gets no tools.

##### `<slicc-support>`

The Support panel (`support`): the customer's support requests from the `support` port, for a host that embeds Adobe Support.
It opens from a help button in the header, between View and Settings (`header #support[data-surface="support"]`, "Support"), and from View and `Alt+1…9`; the rails and the phone's More menu don't list it.
The button carries the number of requests with unread messages in an informative badge (`.badged swc-badge[data-count]`), and its label and tooltip add "{n} unread" ("Support, 1 unread").

**Account.** Signed out (`signed-out`, and `signing-in` while the port signs in) it shows only a sign-in card (`[data-sign-in]`): "Get help from Adobe Support", that signing in picks the organization, and **Sign in with Adobe** (`data-action="sign-in"`, with `signIn`, pending while signing in; it calls `signIn()` in the click, so the port can open a sign-in window), a rejected sign-in's sentence in `[data-error]`. Signed out, it asks the port for no conversation.
Signed in, the list ends with "Signed in as {identity}, {org}" (`[data-account]`) and **Sign out** (`data-action="sign-out"`, with `signOut`); a rejected sign-out shows above the list (`.banner [data-error]`).
`not-enrolled` says "Support isn’t set up for {org, or this account} yet. Ask your Adobe contact to add you, or sign in with another account." (`[data-empty="not-enrolled"]`). With `request: 'pending'` the card (`[data-request="pending"]`) reads "Your request is waiting for approval" and "Adobe is reviewing your request for {org}. You can start once it’s approved, or sign in with another account."; with `request: 'declined'` (`[data-request="declined"]`) "Your request was declined", "Adobe declined your request for {org}. Ask your Adobe contact, or sign in with another account." and the port's `reason`, if any, as plain text (`[data-reason]`).
When the account (identity and org) changes (checked on every `status` and `threads` event, and when the panel opens or comes back from behind another tab, which detaches it), the port signs out, or an open request's account turns `not-enrolled`, the panel goes back to the list and drops drafts, keys, the open conversation and late answers, as for a model or port swap; an open request and drafts survive closing and reopening the panel only for the same account and port.

**List and conversation.** The list (`.bar[data-surface="support"]` with the channel name, `[data-channel]`, and **New request**, `data-action="new-request"`, while the port is `ready` or `offline`) has a row per request in the port's order (`li.row[data-id]`, `data-unread`, `data-resolved`) with its title (the first line of its first message), a **Resolved** badge (`[data-badge="resolved"]`), an "{n} unread" badge (`[data-badge="unread"]`) and how long ago it last changed; `loading` shows "Loading requests…", no requests "No requests yet." (`[data-empty]`), and `offline` keeps the list under the port's `detail` (`[data-offline]`).
A row opens the conversation (`reveal(id)` too, so `panel open support --section <id>` works): a back button (`data-action="back"`, "All requests"), the title (`[data-title]`), and the messages (`article.message[data-id][data-author="customer|support"]`: the name, how long ago, "Edited", and the body as strict markdown, so HTML, images and links other than `https:` don't render; a deleted one reads "This message was deleted."), taking the height the reply editor leaves.
Once a conversation with unread messages shows, the panel acknowledges its last message (`read(id, through)`), again after each `thread` event for it; one that loads after the panel closed or while its tab is hidden is acknowledged only when it shows.

**Writing.** **New request** opens a form with a topic picker when the port has `topics()`, one message (`textarea[name="message"]`, up to 2,000 characters) filling the panel, **Cancel** (`data-action="cancel"`) and **Send** (`data-action="send"`); there is no title field, and the sent request opens.
A request is one message, and the port's `title` comes from it: its first non-blank line, trimmed, cut at the last space within 120 characters with "…" (mid-word only without a space), shown under the editor (`[data-derived-title]`, "Title: …").
So the message reads once wherever the title is shown above it (Opspile's root is the title, the topic and the body, separated by blank lines), `body` is the rest after that line; a cut title's body starts with "…" and the rest of the line; a one-line message sends the line as both title and body, and Opspile leaves a body equal to the title out of the root.
Both editors (`.editor[data-editor]`) grow with the text: the request's fills the form, the reply (`textarea[name="reply"]`) starts at three lines and grows to 40% of the window, under the conversation.
Below the text: **Bold**, **Italic**, **Code** (a fenced block for several lines), **Link** and **Bulleted list** (`[data-format]`, also <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>B</kbd> and <kbd>I</kbd>) write markdown around the selection; **Preview** (`data-action="preview"`, `aria-pressed`) shows the strict markdown as it will render (`[data-preview]`); from 1,800 characters a count shows ("1,800 / 2,000", read as "1,800 / 2,000 characters", `[data-count]`, `data-full` at the limit); and **Send** with its icon is disabled until the text is valid (the field takes at most 2,000 characters).
A reply sends on <kbd>Enter</kbd> and adds a line on <kbd>Shift</kbd>+<kbd>Enter</kbd> like the chat composer (with Settings' "Enter sends" off, <kbd>Enter</kbd> adds a line), and <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>Enter</kbd> always sends; a new request sends on <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>Enter</kbd> only, because its first line becomes the title. The line under the editor (`#hint`) says which.
Both say who can read it before anything is sent (`[data-audience]`): "{audience, or Your team and Adobe Support} can read this. Only what you write here is sent."
Drafts are kept per request (and one for the new request with its topic), across switching requests and closing the panel; a sent draft clears only if it still holds the sent text.
Each write carries an idempotency key, one per intent, kept while the text stays the same, so **Send** after a failure (its sentence in `[data-error]`, the draft kept) retries with the same key and a changed text gets a new one; the editor stays editable while a message sends, and anything typed meanwhile goes out with a new key.
A model or port swap drops drafts, keys and late answers.

`notices`, `acknowledge` and the `notice` event of the `support` port are typed, and ignored.

##### `<slicc-network>`

The Network panel, offered when the model has a `network` port, a `guests` port, or both.

**Connection.** The route and its health in plain words, with the bios `detail`; when the status has `browser`, a line on browser automation (`data-browser`: through the SLICC extension, through slicc on this computer (`proxy`, or a linked device on this computer), through a linked device's browser, that slicc on this computer has no browser to control when it carries the traffic and `via` is `null`, or not available with how to get it); **Check again** (`data-action="check"`) with `check`; and recent failures with host, error and time.
With `setExit`, an **Internet traffic** picker (`data-action="exit"`, in `[data-exit-picker]` with the exit's kind) and the route line saying where traffic goes; under the picker, a warning that traffic waits while the chosen device isn't connected (`data-exit="device"`, `data-held`, with **Send directly**, `data-action="exit-direct"`, which calls `setExit(null)`) or, when `route` isn't `tailnet`, the Tailscale exit node in use (`data-exit="node"`).
A **Tailscale** section (`data-tailnet` with the state) when the status has `tailnet`.
**Reach every site**: "Install the SLICC extension, or run slicc on this computer.", the Chrome extension link (`data-action="install-extension"`, with `extensionUrl`) and the commands to run slicc, each a `.command[data-command]` block with a copy button: `curl -fsSL https://get.sliccy.ai/slicc | sh` (`data-action="copy-command"`), `slicc`, and, with Node, `npx sliccy@next`. It folds away when the route already reaches the whole web (`proxy`, `extension`, `link` or `tailnet`, whose line names `tailnet.exitNode`) or a linked device is the exit (`exit.kind` `link`: the route line says "Through slicc on this computer" for a `local` device, or names a remote device and its `policy`, or says it waits for it, and `data-route` is `link` whatever `route` says).

**Linked devices** (`data-links`: `linked`, `connecting`, `reconnecting`, `offline`, `none` or `permission`), when the status has `links`:

- a **Prompting** or **Watching** badge (`data-controlling`) while a device controls the agent;
- **Allow remote control** (`sp-switch[data-action="remote-control"]`, confirmed when turned on), or `data-control="fixed"` for a device on this computer;
- with `access`, an **Allow** group of **View**, **Control**, **Terminal** and **Browser** switches (`data-action="access-view"`, `access-control`, `access-terminal`, `access-browser`), each confirmed when turned on: Terminal's confirm says it gives a root shell, Browser's that it can drive this browser's tabs as you while this SLICC's own pages and the vault stay out of its reach; Control is disabled while View is off;
- **Asks to follow** and **Allow** (`data-action="allow-follow"`) for a device that asks to follow, and a **Terminal open** badge (`data-terminals`) counting its terminals;
- with `followUrl`, the join details add **Open on another device** with a QR code and the link (`data-join="follow"`, `data-copy="follow-url"`).

**Sync**, with a `tray` port (`data-sync` with the connection), follows the connection: the tray's state, the float's name, role and runtime, the join link, masked (`…/join/••••••`) until **Show** (`data-action="reveal-tray-join"`, then **Hide**), with **Copy** (`data-action="copy-tray-join"`), the followers (`li[data-follower]`), and **Disconnect** (`data-action="tray-disconnect"`, confirmed) or **Reconnect** (`data-action="tray-reconnect"`).

**Leaders**, when the status has `leaders` (`section[data-leaders]` with the count), follow Sync: Sync is this SLICC's own tray and who follows it, Leaders the SLICCs it follows.
Each leader is an `li[data-leader]` (the id) with `data-state`: its name, its hub as a quiet second line and a status light with the state in words (Connecting, Reconnecting, Connected, Disconnected, Failed, Unlinked); `failed` adds its `error` as plain text (`[data-leader-error]`, "Couldn’t reach its hub." without one) and **Retry** (`data-action="retry-leader"`), and `unlinked` says "{name} stopped sharing with this SLICC." (`[data-unlinked]`) without actions.
**Disconnect** (`data-action="disconnect-leader"`) runs at once, since it's reversible: the row stays as Disconnected (a neutral light), with **Reconnect** (`data-action="reconnect-leader"`) and **Forget** and no Disconnect or Retry.
**Forget** (`data-action="forget-leader"`) asks "Forget {name}?" ("To follow it again, you’ll need a new invite from it.") with a negative confirm, and the row goes.
Each shows only when the port has its method; while one runs the row's buttons are disabled, and a failure shows in the row (`data-error="leader"`).

**Guests**, with a `guests` port (`section[data-guests]` with the count), follow Leaders: **Invite a guest** (`data-action="invite-guest"`, accent, disabled while no cone is live; frozen cones are left out of the invite too), or, while `unavailable()` (or the last `unavailable` event, without the method) is a sentence, that sentence, subdued (`[data-guests-unavailable]`).
Each seat is an `li[data-seat]` (the id) with `data-connected` (`true` or `false`): its label, "on {cone}" as a quiet second line (`[data-seat-cone]`), "Expires in {n} hours" under a day, "Expires in {n} days" after, or "No expiry" (`[data-expiry]`), a status light with **Connected** or **Not connected**, a count badge (`data-pending`) "{n} waiting", named "{n} waiting for review" when `pending` is above 0, and **Revoke** (`data-action="revoke-guest"`), which asks "Revoke {label}?" ("Their link stops working at once. To let them back in, invite them again.") with a negative confirm; while it runs the rows' buttons are disabled, and a failure shows in the row (`data-error="guest"`).
With no seats it says "No guests yet." (`[data-guests-empty]`).
Invite opens `<slicc-guest-invite>`, a modal:

- **Cone** (`#guest-cone`): the active cone, or a selected scoop's cone, else the first;
- **Name** (`#guest-name`): required, trimmed, at most 40 characters, "Shown to you and in the cone, never set by the guest.";
- **Link expires** (`#guest-expiry`): 1 hour, 1 day, 7 days (default) or 30 days;
- **Their messages** (`#guest-messages`): You approve each one, The automatic check decides, {cone} decides, {scoop} decides for each of the cone's scoops, or No review (`user`, `agent`, `cone`, `scoop:<name>`, `off`);
- **Their tool calls** (`#guest-tools`): `user`, `agent` and `scoop:<name>` only;
- both gates `user` by default, each with the chosen option's meaning under it.

When the port has `gates()`, each picker offers exactly its list, in order (`scoop:*` as one choice per scoop of the chosen cone, a concrete `scoop:<name>` only when the cone has that scoop, `off` for tool calls reading "Tool calls run without review."), starting on `user` when listed, else the first; a list with no choice left for the cone offers `user`.
**Create link** (`data-action="create-guest-link"`) calls `mint(cone, { label, expiresAt, gates })`; while it runs the form is busy and Escape does nothing, and a rejection shows inline (`data-error="guest"`).
On success the dialog shows the URL once (`[data-guest-invite="link"]`): a read-only field (`data-copy="guest-url"`) with **Copy** (`data-action="copy-guest-url"`), "This link is shown only once. Copy it now." and **Done** (`data-action="done-guest"`).
The URL is never stored or shown again: closing the dialog drops it.
With `guests` and no `network`, the panel shows only the Guests section, still titled Network with its rail icon, and the header's Network and remote indicators stay hidden; the tray's connection chip is then a plain status.

**Header indicators.** The **Network** indicator (`data-network`, `data-health`) opens the panel: only its name for `ok`, else a status light, yellow for `limited` and red for `failing`, with the state in its text; the state is always in its label, and `detail` is its tooltip, adding "Tailscale is connected." while the tailnet runs; on a phone, a cloud icon for the state.
While a linked device asks to follow, controls the agent, watches it or has a terminal open, an indicator (`data-remote`: `ask`, `prompt`, `terminal` or `watch`) sits before it, **{name} asks to follow**, **Controlled by**, **Terminal open from** or **Watched by** the device's name (or the number of devices; in that order of precedence), says who does what in its tooltip and opens the panel too.

**Disclosures.** **Link another device** and **Other ways to reach every site** are quiet chevron disclosures (`swc-icon-chevron-right` in the label's colour, turned down when open, mirrored right to left, still under reduced motion, with the Spectrum focus ring), as are the install logs in Install / Update and **Removed** in Settings › Secrets; none shows the browser's marker, and once opened they stay open across a layout switch.

##### `<slicc-tray>`

The tray items in the header, each opening a panel when that panel is in `panels`: the connection (`#chip`, a status light with the float's name and followers, `data-surface="network"`, neutral and labelled "…, can’t follow" exactly when the follow light reads "Can’t follow") opens Network at **Sync**, and the budget (`#usage`, `data-surface="monitor"`) opens the Monitor.
The budget chip reads "Budget 32%", or with the budget's `provider` that provider and the window, "Adobe weekly 32%" (`adobe` is Adobe, `xai` SuperGrok, any other id as it is); its label and tooltip lead with the same words.
Both chips keep their text on one line.
With `narrow` (set on tablets) the budget chip leaves out the window, "Adobe 32%", which its label and tooltip keep; a connection that isn't live shows only its state, "Reconnecting", its label keeping the float's name and followers.
Without the panel an item is a plain status with its label.

##### `<slicc-confirm>`

The confirmation dialog `confirm()` opens.
Not for direct use.

##### `<slicc-prompt>`

The name dialog `prompt()` opens.
Not for direct use.

##### `<slicc-guest-invite>`

The invite dialog of the Network panel's Guests section; its gate pickers follow the `guests` port's `gates()` when it has one.
Not for direct use.

##### `<slicc-file-tree>`

Generic.
[`@pierre/trees`](https://www.npmjs.com/package/@pierre/trees) through its `web-components` entry: `paths` (folders end in `/`), `gitStatus`, `expanded`, `query` (shows only matching paths; empty shows all), `reveal(path, focus, options)`.
`expanded` also opens and closes the folders of a mounted tree, a `tree-expand` event (`detail.expanded`) reports the open folders when the user changes them, and the tree keeps them when moved, such as into a floating group.
It has no search field of its own.
A folder name or flattened chain (`northern-harbor-archives/tidal-observations-collection`, with the library's `/`) too long for the row ends in one ellipsis, left to right or right to left; a folder name reads in its own script's direction (`unicode-bidi: plaintext`), so a Hebrew or Arabic one ends in its ellipsis on the left, and every row carries its full name as a `title`, indent and chevron kept.
A file name too long for the row ellipsizes its name and keeps its extension at any width, "tide-summary… md" (the library splits after the dot, and the browser's ellipsis drops whole letters, so a sliver of space can stay before the extension).
The library would give up that split in a narrow row and cut a file name from its start ("…kage.json"), and split folder names too; the tree keeps the split at every width, shows a folder name as one run in its own direction, and asks for `flattenedSegmentsTruncation: 'end'`, so a chain gets one ellipsis.
A row's focus ring shows only with keyboard focus: the library draws it on the focused row (`data-item-focused`) on a mouse click too, so the tree hides it when the row isn't `:focus-visible`, and `focus(options)` passes `focusVisible` down. Under forced colors a selected row keeps a `Highlight` outline.
Fires `file-open` on click and on <kbd>Enter</kbd>, and `tree-search` (`detail.key`) when a letter or digit is typed, for the panel's search field.

##### `<slicc-code-view>`

Generic.
A highlighted file through [`@pierre/diffs`](https://www.npmjs.com/package/@pierre/diffs): `path`, `contents`, `color`.

##### `<slicc-diff-view>`

Generic.
A diff through `@pierre/diffs`: `path`, `oldText`, `newText` (`null` for an added or deleted file), `color`, `diff-style` (`unified` or `split`).

Files and diffs open in one editor group next to the chat.
Panels ask for them with `open-file` and `open-diff` events (`{ path }`), which `<slicc-app>` handles, or call `app.open('file' | 'diff', path)`.

Keys: <kbd>Alt</kbd>+<kbd>1</kbd>… opens and focuses a panel, <kbd>F6</kbd> and <kbd>Shift</kbd>+<kbd>F6</kbd> move between groups, <kbd>Ctrl</kbd>+<kbd>]</kbd> and <kbd>Ctrl</kbd>+<kbd>[</kbd> between tabs, <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd> switches the theme.
Focusing a chat panel this way, or with `show('chat')`, right after a touch or pen tap leaves focus where it is, so no on-screen keyboard opens; after a key or mouse click it focuses the composer (its log without one) with a fine pointer, and the log with a coarse one.
In terminal and browser tab strips, <kbd>←</kbd> and <kbd>→</kbd> switch tabs.
In the agents and changes lists, arrows, <kbd>Home</kbd>, <kbd>End</kbd> and <kbd>Enter</kbd>; in the file tree, its own arrow keys and <kbd>Enter</kbd> to open.
In the composer, <kbd>Enter</kbd> sends, <kbd>Shift</kbd>+<kbd>Enter</kbd> adds a line and <kbd>Esc</kbd> stops a reply.

#### Confirmations

Destructive actions ask first: reverting one change or all, deleting a frozen cone, forgetting a memory, disconnecting an account or the tray, and closing a terminal.
`confirm({ title, body, action, variant, cancel, trigger })`, exported from `dist/slicc-ui.js`, opens a modal alert dialog (1.12 `sp-alert-dialog`) inside `<slicc-app>`'s themed shadow root and resolves `true` on the action and `false` on Cancel or <kbd>Esc</kbd>.
`cancel` renames Cancel, for example “Don’t allow” next to “Allow”.
Focus starts on Cancel and goes back to `trigger` (default: the focused element) when it closes.
Under forced colors the shared dialog styles (`dialogStyles`, also used by the import, guest invite, approval and value dialogs) outline the `<dialog>` and drop the `sp-alert-dialog` border, so nothing scrolls sideways.
`variant` is `destructive` (default, a negative button) for actions that lose data for good, or `confirmation` (accent) for ones you can take back, like disconnecting.
Title the dialog with a question, say what can’t be undone in `body`, and name the action with a verb.

```js
import { confirm } from './dist/slicc-ui.js';

if (await confirm({ title: 'Delete harbor?', body: 'Its scoops and messages are deleted. You can’t undo this.', action: 'Delete' })) remove();
```

`prompt({ title, label, action, value, trigger, submit })` asks for one line of text in the same kind of modal dialog, with a 1.12 `sp-textfield`.
Focus starts in the field, <kbd>Enter</kbd> or the action submits, and <kbd>Esc</kbd> or Cancel resolves `null`; the action stays disabled while the trimmed value is empty.
With `submit`, the dialog awaits it with the action pending and resolves the trimmed value once it does; if it throws, the dialog stays open and shows the error under the field.

```js
import { prompt } from './dist/slicc-ui.js';

const name = await prompt({ title: 'New cone', label: 'Name', action: 'Create', submit: (name) => model.agent.createCone(name).then(() => {}) });
```

#### Sprinkle bridge

A sprinkle's frame gets `window.slicc` with `name` and `lick(event)`. When the model's `sprinkles` port has `call`, it also gets:

- `slicc.readFile(path)` resolves with the file's text.
- `slicc.exists(path)` resolves with a boolean.
- `slicc.getState()` returns the sprinkle's saved value, or `null`, synchronously: the frame is built with it, so `var saved = slicc.getState()` works on load.
- `slicc.setState(value)` updates that value at once and resolves when it is saved.
  State is JSON: what `JSON.stringify` drops or changes is gone (a `Map` becomes `{}`, `NaN` becomes `null`), and a value it can't serialize, like a cycle or a function, rejects and leaves state as it was.
  It outlives the frame: reopening the panel or rebuilding the sprinkle starts with it.

Paths are the agent's: `/shared/…` and `/home/…`, nothing else.
A refusal or a missing file rejects with an `Error`.
There is no `exec`: a sprinkle that needs a command asks its cone with `slicc.lick()`.
Without `call`, none of the four exist, so guard them (`typeof slicc.readFile === 'function'`) and fall back.
A dip's frame gets the same `slicc`, with `getState` and `setState` only when the port has `dipCall`; `readFile` and `exists` always reject there (see [`<slicc-dip>`](#slicc-dip)).

##### `cgi-bin/`

A sprinkle's `fetch()` of a URL under `new URL('cgi-bin/', document.baseURI)` runs the sprinkle's own script through the port's `cgi`, so `fetch('cgi-bin/items')` answers with what `<sprinkle>/cgi-bin/items` prints, CGI/1.1 style.
Every other URL goes to the frame's own `fetch`, unchanged.
The answer is a real `Response`: `status`, `statusText`, `headers`, `url`, and a body that streams as the script prints, so `json()`, `text()` and `body.getReader()` work; a `HEAD` and a `101`, `103`, `204`, `205` or `304` have no body.
The request goes as `{ method, path, query, headers, body }`, as the `Request` constructor made it (a string body gets `text/plain;charset=UTF-8`, a `FormData` its multipart boundary), with `Accept: */*` and the browser's `Accept-Language` when the sprinkle set none; `path` is what follows `cgi-bin/`, still percent-encoded, `query` has no `?`, and the body is base64.
A `301`, `302`, `303`, `307` or `308` with `Location` is followed as `fetch` does (a `303`, or a `301` or `302` after a `POST`, becomes a `GET` without a body), up to 20; `redirect: 'manual'` returns the redirect and `redirect: 'error'` rejects.
Aborting the `fetch` (its `signal`) or cancelling the body stops the script (`cgiClose`); a failed `cgi` or `cgiRead` rejects with a `TypeError`, as a network error does.

A form never navigates the frame: the bridge cancels every `submit` (except `method="dialog"`) and `form.submit()`.
A form whose action (or its submitter's `formaction`) is under `cgi-bin/` goes the same way, with its `formmethod`, encoded as `enctype` says (`application/x-www-form-urlencoded` by default, `multipart/form-data` or `text/plain`); a `GET` form replaces the action's query.
The bridge cancels the browser's own `submit` before any page handler runs and stops it there, then dispatches a copy (a `SubmitEvent` with the same `submitter`, `isTrusted` `false`) to the form, so stopping the copy's propagation can't navigate the frame.
A handler that calls `preventDefault()` on that copy, on the form or above it, or an `onsubmit` that returns `false`, keeps the bridge from sending it.
The form then gets a cancelable `slicc-cgi` event with `detail.response` (or `detail.error`); unless it's cancelled, an answer with `Location` rebuilds the sprinkle, with its latest state.

The element sends `cgi` with its own sprinkle id, never one from the frame, posts the head as soon as the port answers, then calls `cgiRead` until `done`.
A guest seat gets a `403` for every request, a frame without `call` a `404`, and a read-only, watch-only or frozen frame may `GET` and `HEAD` only; any other method gets a `403` without reaching the port.
The port does every other check (paths, ownership, limits).

##### Page frames

A sprinkle can show any web page next to its own content with `slicc.frame`, for example to review a page and get what the user annotates on it.
The sprinkle frame can't hold the page itself: a nested frame inherits its `allow-scripts allow-forms` sandbox and opaque origin, so the page would get no cookies or storage, and many sites break.
So `<slicc-sprinkle>` renders the page in a [`<slicc-framebuster>`](https://github.com/ai-ecoverse/slicc-webcomponents#slicc-framebuster) (from `@ai-ecoverse/slicc-webcomponents`) beside the sprinkle's frame, in its own shadow root, where the page keeps its own origin; the sprinkle only places it and gets its annotations.
`slicc.frame` exists when the `sprinkles` port has `frameOpen`:

- `slicc.frame.open({ url, rect })` resolves with the frame's id. `url` is an absolute `http:` or `https:` URL without a user name or password, never the app's own origin; `rect` is `{ x, y, width, height }` in CSS pixels of the sprinkle's viewport (each finite, clamped to 0 to 16,384), and at least 120 by 80 pixels of it must be inside the sprinkle's frame, so a sprinkle can't load a page out of sight or as a speck over its own content; `open` and `move` reject otherwise ("A page frame needs at least 120 by 80 pixels inside the sprinkle.").
- `slicc.frame.move(id, rect)` moves it, `slicc.frame.close(id)` closes it, and `slicc.frame.show(id, annotations)` shows existing annotations in the page.
- `slicc.frame.on('annotations', ({ frame, annotations }) => …)` gets each batch the user sends from the page, and `slicc.frame.on('closed', ({ frame }) => …)` a frame the app closed; both return a function that removes the listener.

The page sits above the sprinkle's frame at `rect`, clipped to that frame's box, so the sprinkle can't draw over it.
`open` resolves once the port has let the frame load (below), and rejects with "There is no page frame here." when `slicc-framebuster` isn't defined, with `read-only` on a read-only, watch-only, frozen or guest sprinkle, past 4 frames per sprinkle, with the port's error when `frameOpen` refuses, and with "The page frame was refused: {reason}." when the component refuses it; `move`, `close` and `show` reject for an id that isn't open.
The app closes every frame when the sprinkle's frame loads again, when the sprinkle navigates its frame to another page (with `closed`, which only a listener in a page with the bridge gets), when the sprinkle goes or becomes read-only (its owner cone frozen included, at once), when the component refuses an open frame (those three with `closed`), and when the element leaves the page.

An annotation has the shape of mcpcat's Browser Annotation API: an object with an `id` of 1 to 64 characters and a `kind` of `element`, `page`, `text` or `virtual`, plus what the page sends (`url`, `title`, `target`, `text`, `metadata`, `comment`, `controls`, `createdAt`, …), at most 64 KiB of JSON.
Each batch, from the page or for `show`, is cut to its first 200, copied as JSON, and anything else is dropped; an empty batch goes nowhere.
A batch doesn't lick the cone: the agent gets annotations from mcpcat, which runs a command per batch, and a sprinkle that wants to tell its cone still calls `slicc.lick()`.

Nothing else passes between them: the page gets its `src`, its size and the annotations from `show`, and the sprinkle gets annotation batches.
The page's own messages to the app's window (`parent` or `top`) reach no sprinkle: the element acts only on messages from its own sprinkle's frame, and that frame's bridge only on its `parent`; the frames live in shadow roots, so the page can't list them (`top.frames.length` is 0), and their documents are cross-origin to it.
The sandbox and the page side of the annotations are the component's; the headers that refuse framing (`X-Frame-Options`, CSP `frame-ancestors`) are lifted by the port, only for that frame.

The element talks to `<slicc-framebuster>` as that component defines it: one per frame with `data-frame` (the frame's id), `label` ("Page from {host}"), `left`, `top`, `width` and `height`, a `host` and its listeners, and `src` set last; `show(annotations)` for `show`, and removing the element to close it.
The component calls `host.allow(request)` before it loads `src`, which the element turns into `frameOpen(sprinkle, { frame, url, name })` (`name` is the request's `frameName`, the inner frame's `name`, which a CDP host can find the frame by), handing the component what it resolves with; `host.release(request)` becomes `frameClose(sprinkle, frame)`, one per `allow` with that request's `id` that resolved, and so does closing a frame the component hasn't released.
It relays each `slicc-framebuster-annotations` event's `detail.annotations`, and a `slicc-framebuster-refused` event (`detail.reason`) closes the frame.

#### Panel command

`panelCommand(app, argv, caller)`, exported from `dist/slicc-ui.js`, runs `panel` for an agent or a terminal, so the agent can arrange the UI.
It returns `{ stdout, stderr, code }`; a leading `panel` in `argv` is dropped.
`caller` is `{ agentId, cone?, readOnly? }`: `agentId` is the calling cone or scoop, or `null` for the user at a terminal; `cone` is the caller's cone when the agent already knows it (otherwise the `parentId` chain of `agentId` finds it).

- `panel list [--json]` lists the panels the caller can reach, open or not, with their state (`active`, `shown`, `open` or `closed`) and why one is busy.
  `--json` prints `PanelInfo`s: `id`, `title`, `kind` (`surface`, `chat`, `terminal`, `sprinkle`, `file`, `diff`), home `side`, `agent`, `open`, `visible`, `active` and `busy`.
- `panel open <id> [place] [--section <name>]` shows a panel without moving keyboard focus; `panel focus <id> [place] [--section <name>]` also gives it focus.
- `panel close <id>`, `panel move <id> <place>` (a closed panel opens there) and `panel reset` (the default layout).
- `panel tabs` and `--tab <tab>` are the agent's: it lists the SLICC tabs it can send the command to, and sends it to the one named instead of the one showing the caller's cone; it strips `--tab` before `panelCommand` runs, and the help text names both so `panel --help` tells the whole story.
- A place is `left`, `center` or `right` (a group on that side as the layout is now, with the chats' column as the center, or a new one beside its neighbours), or `--left`, `--right`, `--above`, `--below` or `--within <id>`.
- Ids are the surface ids (`files`, `changes`, `terminal`, `monitor`, `settings`, …), `chat:<agent>`, `terminal:<id>`, `sprinkle:<id>`, `file:<path>` and `diff:<path>`.
  `chat` is the caller's cone's chat (without a caller, the selected thread's), `terminal` the active terminal, else the latest open one, else the newest, and a sprinkle can be named by its name alone.

Exit codes: 0 done, 1 no such panel, 2 usage (with the help text), 5 refused; 3 and 4 are left to the agent's transport.

With an `agentId` or a `cone`, the caller reaches the shared surfaces, the chats of its cone and its scoops, its cone's sprinkles and the built-in ones; anything else is reported as missing.
With `readOnly` (a page that only follows), everything but `list` and `--help` is refused.
The command refuses (code 5) to close a terminal (its shell would stop), the last chat, or a busy panel, and to move or reset while a panel is busy.
A panel says it is busy with a `busyReason` string: Settings while signing in or entering a key, Install / Update while a package installs, a chat while a question waits.
For an agent, it also refuses to reopen a panel the user closed in the last 60 seconds (or to reset the layout then), and while the user is typing (a key in a text field in the last 3 seconds, or a focused field with text), `focus` only shows the panel.
On a phone, `move` changes nothing.
`app.panels` (`Panels`) is the controller under the command, with `list()`, `find(id)`, `open(id, { place, section })`, `focus`, `close`, `move(id, place)` and `reset()`, each returning `{ code, message }`, without the agent-only rules.
Agent changes are saved with the layout.

#### Model

`SliccModel` ([`src/model/types.ts`](src/model/types.ts)) has one port per backend, so adapters can replace the dummy without UI changes; the types there are the full contract, and changes to them are additive only.
Every port is subscribable with `on(type, listener)`, which returns an unsubscribe function.
Each port below says what backs it in SLICC 7; every optional port, and every optional member, may be left out, and the UI then hides what depends on it.

##### `agent`

Later backed by: [`@ai-ecoverse/slicc-agent`](https://github.com/ai-ecoverse/slicc-agent#in-slicc-spectrum).
Cones and scoops, the active agent, conversations, `send` (with attachments, as a send, a steer or a queued follow-up) and `stop`, the queue, suggestions, answers to questions, permission decisions, compaction, clearing, the model per agent and new scoops.
`clear(agentId)` starts a new conversation: on a cone, a port with `freeze` first puts the old one in the Freezer as its own row, which thaws into a cone of its own; a scoop's is just reset.
An error part (`{ type: 'error', message, detail?, action?, account? }`) and an error `SystemMessage` may carry `account`, the `Account.id` that the card's **Log in** signs in; slicc-agent sets it on the expired-session card.
Names don't have to be unique, and an optional `Agent.title` names a cone's conversation; without it, the first user message in `messages()` does, and with none loaded but `hasOlder` true, "Earlier messages" (see the Agents list).
Assistant messages stream: the same message is re-emitted as its parts grow and its tool calls go from `running` to `done`.
Optional members:

- `rewind(agentId, messageId)` drops the user turn before that message and everything after it, and resolves with the turn's prompt (text and attachments) for the composer, or `null`.
- `hold()` returns an `AgentHold` (`{ reason: waiting | locked, held }`) while tool results wait for the vault (slicc-agent's `connection.vault`: `waiting` while the vault port doesn't answer, `locked` while it needs a passkey), or `null`, with a `hold` event when it changes.
- `drop(agentId)` removes a scoop: it stops and its working folder is deleted, while its conversation and reports are kept; `createCone(name)` resolves with a new cone (the dummy rejects a taken name).
- `freeze(agentId)`: without it, **Delete cone** and `/freeze` don't show. `frozen()` lists the Freezer's rows; a `FrozenCone` may carry `kind` (`cone`, `scoop` or `agent`), `live` for a conversation still running, and `thawedAs`, the cone a scoop or agent run was thawed into. `thaw(id)` brings a cone back, or forks a scoop or agent run into a new cone, and `discard(id)` removes a row.
- `importProfile(file, { preview, again? })` takes a SLICC 6 profile export (a `Blob`) and resolves with a `ProfileImportResult` (`preview`, the imported `cones`' ids, the `report` path and a `text`), or rejects with a sentence to show. With `preview: true` it only checks: its `ProfileImportPreview` counts the export (`origin`, `createdAt`, `cones`, `scoops`, `frozen`, `bytes`, `skills`, `crons`, `webhooks`), lists the zip paths of `flagged` credential-like files (imported as they are, at 0600, and listed in the report for review), the `providers` to sign in to again and the `mounts` it can't bring, and has `already` (when this export was imported before) or `null`. `importCancel()` stops it, and `importing()` returns a `ProfileImportProgress` (`phase` `idle`, `checking`, `writing`, `done` or `failed`, with `done`, `total` and `text`), with an `importing` event; the UI never sees kernel paths, so the adapter decides how the file reaches the agent.
- `toolLabel(agentId, callIds)` resolves with a short label for a run of tool calls (`callIds` in order), such as "Compare the docs with the live API", or `null`; Spectrum asks once a status with two or more calls is complete, once per set of ids. `stepLabel(agentId, callId)` resolves with a short label for one call, such as "Install the skill into a staging folder", or `null`, as soon as it can, also while the call streams or runs. The agent dedupes, caches and persists both.
- `readOnly()` returns a line, or `null`, with a `readOnly` event: while it's a non-empty string, such as when this follower runs a different major version from its owner, every surface is watch-only just as for a follower without Control (no composer, no cone or conversation actions, no pickers, no Stop, no Accept or Revert in Changes, inline sprinkles view only, no model settling), and the line replaces the follow-based watch-only note under the chat.
- `starting()` returns a line, or `null`, with a `starting` event: while it's a non-empty string there's no agent yet but one is on its way (such as while SLICC installs or replaces its agent); the chat drops its empty state and the composer queues what's sent until an agent is there (see `<slicc-composer>`).
- `hasOlder(agentId)` says whether `older(agentId, before)` can load messages before the first one in `messages()`; `older` resolves once at least one earlier message has arrived in `messages()`, emitting `messages`, or with `[]` at the start (see `<slicc-chat>`).
- `attachmentLimits()` caps attachment sizes (see `<slicc-composer>`).

##### `files`

Later backed by: slicc-kernel's OPFS.
`list`, `read`, `write`, `remove`, and pending changes with their before and after text (`accept(path, handle?)`, `revert(path, handle?)`, with `handle` as on `changes`).
Optional members:

- `readBytes(path)` returns a `Blob` or `Uint8Array` for binary-safe attaches (the composer's **Attach a file from SLICC** uses it, then routes through `addFiles` so files keep their real MIME kinds and the 100 MB limit); without it, that menu falls back to `read` as text.
- `mountFolder()` asks for a local folder and resolves with its mount point (such as `/mnt/photos`), or `null` when the user cancels; the panel calls it synchronously in the click, so the port can call `showDirectoryPicker()`. `mountFolder(path)` inserts the picked folder at a mount point that waits for one, which `needsFolder()` lists.
- `mounts()` lists the mount points, and `mountInfo()` returns `MountInfo`s (`target`, optional `source` such as a linked device's `ref-node/proj`, and `type`), used instead of `mounts()` when present; `eject(path)` unmounts one (the folder stays on disk).

The port emits `mounts` and then `files` after every mount and eject, those made from the shell included, and `mounts` whenever `needsFolder()` changes.

##### `terminals`

Later backed by: slicc-kernel's terminal API.
Terminal sessions; `backend(id)` returns a `TerminalBackend` for `<slicc-terminal>`.

##### `browser`

Later backed by: [`@ai-ecoverse/slicc-cdp`](https://github.com/ai-ecoverse/slicc-cdp#use).
Tabs, the active tab, `open`, `navigate`, `close`, `screenshot`.
A `BrowserTab` may say it's `controlled` (an agent, or the user's terminal when `agentId` is `null`, is driving it now; `agentId` is the agent of its last action); `favicon` is ignored.
The optional `actions(tabId?)` returns recent `BrowserAction`s, oldest first, all of them (bios keeps 500 per tab for 24 h, 5,000 in all; the panel shows 50 at a time): `{ id, tabId, agentId, kind, target?, value?, length?, intent?, status: running | done | failed, error?, at }`, `kind` one of `open`, `goto`, `back`, `reload`, `close`, `select`, `snapshot`, `screenshot`, `eval`, `click`, `fill`, `type`, `press`, `scroll`, `request` (a `request` has `value` `'GET https://host/path'` and may have no tab), with an `action` event per new or settled action.
`intent` is what the agent said the action is for, a 2–6-word present participle such as "Filling the order form": playwright-cli's `--intent` (or `SLICC_INTENT`), sent on its `Slicc.action` start notification, which the embedder cleans and leaves out for untrusted callers; the panel still treats it as untrusted text.
The optional `watch(tabId, size?)` streams `frame` events (`{ tabId, src, at }`) for a controlled tab and returns a stop function; the panel watches only the focused tab while it's controlled and visible, at the frame's CSS size.
**Stop** calls `agent.stop(agentId)`.

##### `settings`

Later backed by: local storage.
Theme, model, thinking level, composer and diff preferences, the models on offer, and accounts.
A model can say it is its provider's `default`.
Emit `settings` or `accounts` when the models on offer change.
`Account.signIn` (`{ url, code? }`) is a `signing-in` account's sign-in page and device code, and `connect` takes an optional fourth `options` (`{ method: 'sign-in' | 'key' }`) for an account that signs in or takes a key (`auth: 'oauth'` with `secret: 'api-key'`).

**Providers.** The optional `providers()` returns the `ProviderOption`s that can be added (`{ id, name, description?, auth: 'api-key' | 'oauth' | 'fields' | 'local', fields?, keyUrl?, needs?, blocked?, vaultName?, keyOptional? }`, sorted by name, added ones included), with a `providers` event when they change; `id` is pi-ai's provider id and becomes the `Account.id`.
With it, `accounts()` lists only added accounts, `connect(id, secret?, fields?)` adds one (`group: 'providers'`; a `fields` provider becomes an `api-key` account with `store: 'vault'` and only its non-secret `fields`), and the optional `remove(id)` drops one.
`Account` adds `keyUrl`, `description`, `vaultName` (the vault record for its key, else pi-ai's environment-variable name), `keyOptional` and `url` (an `mcp:<server>` account's server URL).
`keyOptional` is set on both when the provider connects from its fields alone: its row says where its key is only while the record is live, so removing the key leaves it connected, and without one Disconnect and Remove call no `vault.remove` and promise no key (nor does Remove when the vault port has no `remove`), while a record the vault lists still counts on a vault that can't take a key.
A kept key with a `vaultSetting` field needs a new key when the vault port can take a key but has no `settings`; with a vault port that can't take a key (no `put` or `enter`), a typed key on a `store: 'vault'` account is refused (“The vault can’t store this key. Update the vault, then try again.”) and never reaches `connect`; without fields it never opens the vault's own field by itself.
While the vault's list hasn't loaded, every keyed action waits: a typed key keeps Save disabled with “Loading the vault…” and stays in its field, and Disconnect and Remove stay disabled, with “Loading the vault…” under the row (`[data-notice=loading]`); a typed key also waits for a locked vault, and only a provider being added connects without one.
`needs: 'cors-free-transport'` is static (the provider doesn't answer a browser); `blocked: 'cors-free-transport'` is live, set while the current transport can't reach it, and cleared by a `providers` and an `accounts` event when an extension or a linked slicc appears.

**MCP servers.** The optional `addServer(name, entry)` and `removeServer(id)` exist only on the owner's connection and answer `McpEdit` (`{ ok: true }` or `{ ok: false, code?, reason }`, an answer and not a rejection, with nothing written; `code` is an `McpRefusalCode`): `name` is the `mcp.json` key, `entry` is `{ url, token? }` plus any `mcp.json` field, `id` is the row's `mcp:<server>`, and the row changes with the `accounts` event once the file watch reconciles.
`removeServer` forgets the server's local OAuth state only; the vault records and the page's registration are Settings' to remove once it answers `{ ok: true }`.
The optional owner-only `refusals()` answers `{ [server]: { code, reason } }` for the refused entries, which aren't on the replicated rows.
`Account.state` (`McpState`: `connecting`, `connected`, `needs-secret`, `needs-auth`, `failed`, `disabled` or `refused`) says how an MCP server is doing, and `auth: 'local'` on one means it has no sign-in; `identity` is its host (`''` for a refused entry with no URL), and `url` has no user, password, query or fragment.
The optional `origin` (`AccountOrigin`, `{ kind: 'plugin'; name: string }`) marks a server from an Agent Plugin: it is read-only, so Settings never offers Remove for it, `connect(id)` with no secret on its `disabled` row turns it on, and `disconnect(id)` in any other state turns it off, back to `disabled`.

##### `changes` (optional)

Later backed by: `@ai-ecoverse/slicc-agent`.
Pending changes from git instead of the file system: `changes()`, `accept(path, handle?)` (stage), `revert(path, handle?)` (discard), and a `changes` event, as on `files`.
When present, the UI reads changes only from this port, the rail's count included.
A `Change` may carry `repo`, its repository root; put the active agent's repository first.
A `Change` may also carry `handle`, an opaque string for the exact revision the row shows; the UI passes it back as the second argument of `accept` and `revert` and never shows, logs or parses it, and without one passes `undefined`, so a port that takes only the path keeps working. The UI keys its rows and state on `path`.
The optional `unavailable()` returns why there can be no changes (no git, no repository), which the panel shows with commands in backticks made copyable, or `null`; emit `changes` when it flips.
The optional `commands()` adds more copyable commands under that text, in order, without repeating its own.

##### `memory`

Later backed by: `@ai-ecoverse/slicc-agent`.
Memories with scope, section, tag and body; `save` and `remove`.
`source: 'notes'` marks free text the panel shows as an entry titled after its section; saving it makes it an entry.
The optional `scopes()` lists the scope picker's choices as `{ id, name, label, group }`, ungrouped first, then under “Cones” and “Roles”; without it the picker offers `global` and each cone.
The optional `name` is the scope's own name when `id` is an opaque handle (slicc-agent sends UUIDs): an ungrouped scope with `name: 'global'` is the shared scope, like `id: 'global'`.
Either way the panel puts its own **Everyone** (`*`, every memory) first and labels the shared scope **Shared**, with the group icon and the “Shared” mark.
The panel re-reads `scopes()` on `memories` and `agents`, so emit `memories` when the list changes.
A scope that disappears falls back to Everyone.
A memory remembered while Everyone is picked goes to `global`; a port with opaque ids maps that to its shared scope.
`createDummyModel({ memory: 'agent' })` (`?memory=agent` on `/ui/`, `legacy` by default) serves scopes the way slicc-agent does: invented UUID ids with the old id as `name`, memories on those ids, and `save` mapping `scope: 'global'` to the shared scope.

##### `monitor`

Later backed by: all of them.
A snapshot of vitals, alerts and sections, re-emitted as the system changes, and `resync`.
A `MonitorRow` has `name`, `meta`, `status` (`active`, `idle`, `warn`, `error`), optional `badges`, an optional `depth` (the indent level, for trees such as the task graph) and an optional stable `id` (the key while rows update).

##### `sprinkles`

Later backed by: [`@ai-ecoverse/slicc-agent`](https://github.com/ai-ecoverse/slicc-agent#sprinkles).
Sprinkles (`inline` ones show as dips in the chat, not in the rail) and `send`, which turns a sprinkle's lick into a lick on its cone.
The rail groups sprinkles by `agentId`: the selected cone's first, then the other cones' in the agents list's order, each group set apart by a line (`.rail .cones`) and each button carrying `data-cone`.
A sprinkle of another cone reads `{cone name} / {title}` in its tooltip, label and tab; the name comes from the agents list, so give each sprinkle an `id` that stays stable when a cone is renamed, such as `{coneId}/{name}`.
The optional `call(id, method, args)` serves the [sprinkle bridge](#sprinkle-bridge) for sprinkle `id`: `readFile` and `exists` (`[path]`) resolve with a string and a boolean, `getState` (`[]`) with the saved value or `null`, and `setState` (`[value]`) once saved.
`cgi` (`[{ method, path, query, headers, body }]`, `headers` as `[name, value]` pairs, `body` base64 or `null`) resolves once the script's CGI headers are in, with `{ status, statusText, headers, body, done, stream }`; `cgiRead` (`[stream]`) long-polls for `{ body, done }`, and `cgiClose` (`[stream]`) stops the script (see [`cgi-bin/`](#cgi-bin)).
The adapter owns path policy and keeps state per sprinkle; `<slicc-sprinkle>` awaits `getState` before it builds a frame, mirrors what the frame saves, and forwards only the first four methods from its own frame's `slicc-call`, the `cgi` ones only through its `fetch` and forms.
The optional `frameOpen(id, { frame, url, name })` lets sprinkle `id` show `url` in page frame `frame`, whose inner frame is named `name` (see [Page frames](#page-frames)): it resolves once the host lifts `X-Frame-Options` and CSP `frame-ancestors` for that frame only (a declarativeNetRequest session rule with the extension, CDP `Fetch` with the CLI; the component loads `src` only after that), with whatever the component's host needs back, or rejects to refuse the URL; the adapter owns the policy beyond the element's own checks, such as SLICC's other origins.
`frameClose(id, frame)` takes the rule back, once per `frameOpen` that resolved, however the frame closed. Without `frameOpen` a sprinkle has no `slicc.frame`.
The optional `dip(ref, { action, data })` turns a dip's lick into a lick on the cone `ref.agentId` (`ref` is `{ agentId, messageId, index }`, whatever the dip's surface), and the optional `dipCall(ref, method, args)` serves its `getState` (`[]`, the saved value or `null`; a rejection counts as `null`) and `setState` (`[value]`). Without `dip`, ` ```shtml `, ` ```shtml=composer ` and ` ```shtml=toolbar ` blocks stay code; without `dipCall`, a dip only licks.
The dummy keeps state in memory and maps `/shared/x` to `/home/x` in its files, refusing anything outside `/home`; it answers every `cgi` with a canned `200` `application/json` (`X-Slicc-Cgi: dummy`) echoing the method, path, query, content type and body, in two chunks; a dip's lick lands on its cone as a `Dip` lick, and dip state lives in memory under `dip:{agentId}/{messageId}/{index}`.
A few dip licks get a scripted reply of their own (`dipReply` from `/dummy`): `deploy` with a `target` deploys there with a command, except `production`, which asks again with a composer dip ("Deploy to production?", `shipAsk`), whose `ship` deploys (and runs the smoke tests when `smoke` is set) and `cancel` leaves it; `refresh` clears the forecast cache.

##### `tray`

Later backed by: the tray protocol.
Connection, role, float kind, followers, spend and budget; `reconnect` and `disconnect`.
`spent`, `rate` and `budget` are optional: the budget chip's tooltip and label leave out the spend while `spent` is 0 or missing, and the rate while `rate` is, and the chip hides without `budget`, or while it's at 0% with nothing spent.
`budget.provider` is optional: the agent names the selected model's provider whose budget it sends, and without it the chip reads "Budget".

##### `updates` (optional)

Later backed by: BIOS installers ([slicc-bios](https://github.com/ai-ecoverse/slicc-bios#install--update)).
`list()` returns `UpdateItem` rows for BIOS, kernel, agent, grammars, global pnpm packages, skills and UI.
`ready()` reports agent readiness, independently of agent activity; emit `items` whenever rows or readiness change.
The optional `opensAtBoot()`, read once when the app first sees the port, says whether a boot that isn't `ready()` opens Install / Update (without it, every such boot does); return `false` when nothing needs installing and the agent only has to start.
A row's and a package's `progress` (`InstallProgress`) is the `phase` (`download` or `link`) with `done` of `total` packages, and an optional `bytes` (`{ done, total }`), which counts only while `phase` is `download` and its total is above 0, summed from pnpm's `Downloading <package>: <done>/<total>` lines; send it even when pnpm counts a single package, since a few large tarballs are most of an install's time.
Use `queued` for a row that waits for another component; it reads "Waiting" and doesn't count as updating.
Use `starting` for an installed row that is only starting up: it reads "Starting" without a checked line, and the header shows a neutral "Starting" only when nothing is failed, updating or ready.
A `failed` row with an installed `from` version reads "Update failed".
`act(id, action)` resolves when dispatched or rejects with a displayed error; actions are `retry`, `update-now`, `restart-agent`, `reload`, `install-beta` and `back-to-certified` (the embedder asks for confirmation itself).
A row's and a package's optional `releases` (`UpdateRelease[]`) lists the GitHub releases the embedder knows for it, each with its `version`, the release page `url` and optional `notes` (the release body, semantic-release markdown as GitHub returns it); send every release after the installed version up to the new one, plus the installed one for its link. Spectrum orders them by version and never fetches them itself; leave out `releases` or `notes` when there's nothing to show.
Optional `developer()` (false by default) and `setDeveloper(on)`, on the owner's page only, turn developer mode on and off; `setDeveloper` resolves once settled or rejects with a displayed error, and the port emits `items` when either changes.
A row's optional `beta` (`{ version, certified }`) is set while a beta is installed, and its optional `npm` (`{ state, latest?, reason?, changes?: { count, gated } }`, `state` `checking`, `current`, `offered`, `not-offered` or `failed`) is `null` while developer mode is off.
Missing members leave existing adapters working, and the panel reports what it doesn't know as disconnected.

**Packages.** Optional `packages()` returns `PackageItem` rows for optional tools:

- `id` (a short catalog id), `package` (npm name, shown in the name's tooltip and at the top of its Install log) and `label`;
- `description`: npm's, untrusted; HTML tags and comments go and their text stays, entities are decoded, markdown emphasis, inline code, links and images become their text, leading headings, quotes, list markers and code fences go, whitespace collapses, and it's capped at 300 characters with "…"; never rendered as markup or a link;
- `commands` it provides, and `requires` (other package ids, read as "Uses Python" while installed, or "Installs Python too" while not; an installed row leaves out a requirement that isn't installed, since its warning says so);
- optional `notes`: curated caveats, short plain-text lines shown muted under the row and never clamped, stripped the same way, each capped at 300 characters, such as "1 untested dependency: …";
- optional `warnings`: lines with an alert icon (`data-warnings`), such as "Needs Python, which isn't installed. Install Python again to use it.";
- `state` (`available`, `queued`, `installing`, `installed`, `outdated`, `updating`, `removing` or `failed`), the installed `version`, the `offered` version and its `size` in bytes ("28.4 MB on disk" with `unpacked: true`, for npm's `dist.unpackedSize`, else the bare size), `progress` (`InstallProgress`, or `null` for an indeterminate bar), `error`, `actions` (`install`, `update`, `remove`, `retry`, `unpin`) and an optional `log`.

Optional `registry` is `checking` or `unreachable` while the port has no npm data for the row, fresh or cached: send it with `offered: null`, no `size`, an empty `description` and no `commands`, keep an installed row's actions, and give a row that isn't installed `retry` (which refetches) or nothing while checking.
Optional `withheld` is the reason, in words without a prefix, that SLICC offers no version of a package npm has, such as "needs slicc-kernel 1.48.0 or newer"; send it with `offered: null` and no `install` or `update`, and for an installed package send `newer` instead (an installed row with `withheld` still reads "Not offered: <reason>.").
Optional `newer` (`{ version, reason }`) is npm's latest when it doesn't pass the gate but the older `offered` version does, its blocker worded as for `withheld`.
A row with `origin: 'user'` (ids such as `user:user:<name>`) goes into Your packages (`section[data-section="user-packages"]`, shown only when there is one); its `pin` holds `base` (the version SLICC ships, or `null`), the user's `range` and the `project` folder, such as `/opt/user`.
An installed pin reads "Pinned" with `0.24.0 · SLICC ships 0.25.0 · in /opt/agent` ("the version SLICC ships" when they match), and an addition "Added" with `^1.2.0 → 1.2.4 · in /opt/user`; `.meta[data-pin]` is `pinned` or `added`; a `removing` pin reads "Unpinning"; offer `unpin` for pins and `remove` for additions.
Optional `installs` lists where a package is installed, each with its `version`, `where` (a folder such as `/home/cone/.local/share/pnpm`), an optional `user` and an optional `manager` (`pnpm` or `panel`).
A row with any install never offers `install`, nor `remove` unless one install's `manager` is `panel`; one the port still reports as `available` reads Installed, or Update available when `offered` differs, with its first install's `version`.
Each install the panel doesn't own shows in the meta line as `[data-install]`, such as "for cone, via pnpm" or "in /opt/tools", its version in front when it differs from the row's; next to others the panel's copy reads "the panel’s copy" (`[data-install="panel"]`), and Remove is named "Remove the panel’s copy of <label>", since it removes only that copy.
When no install is the panel's, `[data-managed]` reads "Managed by pnpm. Remove it with `pnpm remove -g <package>`." (the command in a `code` element; or "Installed outside this panel. Remove it where it was installed." for another manager); offer `update` for such a row to update it in place, for that user and manager, never as a second copy, and never offer `remove`.
Emit `packages` whenever they change.
Optional `refreshPackages()` refetches the catalog from npm, flips rows without data to `checking`, emits `packages`, and resolves when the fetch settles; a rejection is ignored, since the rows say what happened.
`actPackage(id, action)` keeps the row's button pending until it settles; it shows any confirm itself, resolves without a change when that confirm is cancelled, and rejects with a displayed error on a real failure.
Hooks: `section[data-section="packages"]`, `li[data-id][data-state]`, buttons with `data-action`, `li[data-registry]`, `[data-withheld]`, `[data-newer]`, `[data-size]`, `[data-requires]`, `[data-notes]` and `[data-error]`.

##### `network` (optional)

Later backed by: BIOS ([slicc-bios](https://github.com/ai-ecoverse/slicc-bios#network)).
`status()` returns the `NetworkStatus`, and the port emits `network` when it changes:

- `route`: `link` while a linked slicc carries the traffic (with `exit` naming it), `proxy` for slicc on this computer, `extension` for the Chrome extension relay, `tailnet` while a Tailscale exit node carries the traffic, `page` for the page's own fetch, limited by CORS, or `null`;
- `health` (`ok`, `limited` or `failing`, decided by the port), a one-line `detail`, recent `failures` (`{ url, error, at }`, newest first) and an optional `extensionUrl`;
- an optional `browser` (`{ via, detail? }`, `via` `extension`, `proxy`, `link` when linked devices' browsers carry it (the line names the browser and its device, or counts the connected ones), or `null` when browser automation isn't available); a `declined` flag is ignored.

The optional `check()` tests the route again; a rejected call shows its message in the section.

**Tailscale.** An optional `tailnet` (`TailnetStatus`) shows the Tailscale section: `state` (`off`, `loading`, `needs-login`, `starting`, `running` or `failed`, a status light), a plain-language `detail` (progress, or the failure in an error box with **Retry** through `check()`), a `loginUrl` (**Sign in to Tailscale**, new tab), the `node` (`{ name, addresses }`: the name and first 100.x address, each with Copy), `exitNode` (the name in use or `null`), `exitNodes` (`{ id, name, online }`), `autoExitNode`, `shieldsUp` (a muted line when `true`, a warning when `false`) and `peers` (a count).
`setTailnet(on)` adds the **Use Tailscale** switch (`data-action="tailnet"`); `submitAuthKey(key)` adds an auth-key field to `needs-login` (a password field without a `name`, cleared on submit, never kept in component state); `setExitNode(id | 'auto' | null)` adds the **Exit node** picker (None, Automatic and each node, offline ones disabled) to `running`, with a line saying where traffic goes; `logoutTailnet()` adds **Sign out**, behind a confirm.
Peers are never named beyond the exit-node list.

**Linked devices.** An optional `links` (`NetworkLinks`) shows **Linked devices**, slicc CLIs linked over WebRTC: `joinUrl` and `joinCommand` (each with Copy, `data-copy="join-url"` and `data-copy="join-command"`; both `null` shows "Preparing a join URL…"; both left out, as with no tray, hides the join part and keeps the devices and pairing), an optional `followUrl` (the page URL with `#follow=` and the join URL, shown with a QR code), `devices` and `permission`.
Join URLs let a device join, so the join URL, the command, the follow link and the tray's join link are masked (the last path segment and anything after it, or, without a path, everything after `#` or `?`; text without a URL is masked whole), with `data-secret="hidden"` until **Show** (`data-action="reveal-<copy>"`) sets it to `shown`; a new URL masks again, Copy copies the real value either way, and the QR code stays scannable.
A `LinkedDevice` has:

- `id`, a display `name` (a leading `slicc` shown as `SLICC`), the kernel `host` and `address`, and a `mode` (`local` for a CLI on this computer attached over CDP, or `remote`);
- `offers` (`net`, `http`, `ssh`; `ssh` adds a copyable `ssh <host>`), a one-line `policy`, and `exit` (whether it can carry internet traffic);
- a `state` (`connecting`, `connected`, `reconnecting` or `offline` for one that linked before and isn't there now; every device that ever linked is listed, so a refused one can be allowed);
- optional `control` (`{ allowed, fixed? }`, `fixed` for one on this computer, always allowed) and `controlling` (`prompt` or `watch` while a CLI prompts or watches the agent);
- optional `browsers` (`{ runtime, name }`, listed as `data-browsers`, the runtime such as `pier-nuc/chrome` that the 9222 facade drives) and `kind` (`cli`, or `seven` for another SLICC that follows this one, "Follower" in the row);
- optional `access` (`{ view?, control?, terminal?, browser?, fixed? }`, replacing `control`: only the keys present get a switch, so a CLI sends `{ control, browser }`; `browser` lets the device drive this browser over CDP; `fixed` lists them as always allowed from this computer);
- optional `asking` (a follower waiting to be allowed), `terminals` (how many it has open here), `note` (one warning line, `[data-note]`, with the alert icon, such as a forgotten device's "Pair it again") and `folders` (`LinkedFolder`s: `name`, `source` such as `pier-nuc/proj`, `readonly`, and `mounted`, the mount point once mounted).

Folders list in the row (`[data-folders] li[data-folder]`, `data-mounted` `yes` or `no`, a **Read-only** badge and "Mounted at …"); `mountFolder(source)` adds **Mount** (`data-action="mount-folder"`, `data-id` the source, only on a connected device) and resolves with the mount point, such as `/mnt/pier-nuc/proj`, and `ejectFolder(source)` adds **Eject** (`data-action="eject-folder"`); a failure shows on the links error line.
Each device is an `li[data-device]` with `data-state`, `data-mode` and `data-kind`, and `data-asking` while it asks; once there are devices, the join details fold into **Link another device**.
A paired device is a `local` `cli` row without `control` or `access`.
`permission` is `prompt` (an informative line asking to choose Allow in Chrome's Local Network Access prompt) or `denied` (a warning with **Try again**, `data-action="retry-links"`, through `retryLinks()`).
Without `setRemoteControl(id, allowed)`, `control` is a line saying whether it's allowed; with it, **Allow remote control** is a switch.
Without `setAccess(id, 'view' | 'control' | 'terminal' | 'browser', allowed)`, `access` is a line saying what's allowed; with it the switches call it, and **Allow** on a device that asks calls `setAccess(id, 'view', true)`. Turning View off should turn Control off too.
`unlink(id)` adds **Unlink** (`data-action="unlink"`) to each device and `rotateJoinUrl()` adds **New join URL** (`data-action="rotate-join-url"`), both behind a confirm; their failures show in the section.

**Pairing.** An optional `pairing` (`LinkPairing`: `state` `idle`, `confirm`, `linking`, `linked` or `failed`, the node's short `code`, the device `name` once linked and a one-sentence `error` once failed) adds **Link this computer** (`section[data-pairing=<state>]`) for `slicc pair`, inside **Link another device**, which opens by itself while the state isn't `idle` or an `offline` device has a `note` (one that has to be linked again; a note on a device that is still linked leaves it closed); without `pairComputer` its Link stays disabled.
`idle` has the **Pairing link** field (`#pair-url`, not kept, cleared once accepted) and **Link** (`data-action="pair"`, disabled while empty; Enter submits) through `pairComputer(url)`, whose rejection shows under the field (`[data-error=pairing]`) and keeps the text.
`confirm` shows the code with **Link** (`data-action="confirm-pairing"`, `confirmPairing()`) and **Cancel** (`data-action="cancel-pairing"`); on entering `confirm`, or opening on it, the block scrolls into view and its heading takes focus.
`linking` shows a progress circle and **Cancel**, `linked` a positive light and **Done** (`data-action="done-pairing"`), and `failed` an error box with **Try again** (`data-action="retry-pairing"`, focusing the field) and **Dismiss** (`data-action="dismiss-pairing"`); Cancel, Done, Try again and Dismiss call `cancelPairing()`, and a polite status line (`[data-pairing-status]`) announces each state.

**Exit.** An optional `exit` (`NetworkExit`: `null`, `{ kind: 'tailnet', node }` with a Tailscale node id or `'auto'`, or `{ kind: 'link', id }`) is the default exit.
The optional `setExit(exit)` replaces the Tailscale **Exit node** picker with one **Internet traffic** picker in Connection: Directly, then Tailscale (Automatic and its nodes) and Linked devices (those with `exit: true`), offline ones disabled unless chosen; a chosen device that isn't connected shows that traffic waits, since the exit fails closed.

**Leaders.** An optional `leaders` (`Leader[]`: `id`, the leader's hub origin, unique per leader; `name`, from the link's hello, a leading `slicc` shown as `SLICC`; `hub`, the host to show; `state`, `connecting`, `reconnecting`, `connected`, `disconnected`, `failed` or `unlinked`; and an optional `error`) lists the SLICCs this one follows, shown when non-empty.
`unlinked` means the leader removed this SLICC and bios already forgot it: send it in one status, then leave it out.
`retryLeader(id)` adds **Retry** to a `failed` leader; `disconnectLeader(id)` stops following but keeps the saved join and the device certificate, so the row stays `disconnected` across reloads; `reconnectLeader(id)` resumes without a new link (`connecting`, then `connected`, or `unlinked`, shown once, if the leader unlinked this SLICC meanwhile); `forgetLeader(id)` drops the join and the certificate for that hub, and the row goes, so the leader has to invite this SLICC again.

Without the port, the indicator doesn't show, and neither does the Network panel unless the model has a `guests` port.

##### `notices` (optional)

Later backed by: BIOS.
`list()` returns `Notice`s for quiet, dismissible in-line notices at the top of every chat panel, above the transcript, in list order: `id`, `tone` (`info` reads as informative, `warning` as a notice), `title`, a plain-text `body` and `actions` (`{ id, label }`).
Title, body and labels are text only; notices use `role="status"` and never take focus.
An action is a secondary button that stays pending until `act(id, action)` settles; a rejection shows its message under the body (`[data-error]`), in the notice's text colour after a warning icon in the notice's tone.
The close button, labelled "Dismiss: <title>", hides the notice at once and calls `dismiss(id)` synchronously; it shows again only if the port drops the notice from `list()` and brings it back later.
A notice with `dismissible: false` has no close button and stays until the port drops it; an optional `session: true` marks a notice the embedder keeps for the session, shown like any other, and other fields pass through.
Emit `notices` whenever they change.
Hooks: `[data-notice="<id>"]`, buttons with `data-action`, `[data-dismiss]` and `[data-error]`.

##### `tabs` (optional)

Later backed by: BIOS.
`state()` returns this tab's `TabsState`: `role` (`owner` runs SLICC; `follower` shows the owner tab's SLICC; `connecting` while the owner boots or hands over; `alone` without SharedWorker), `stalled` (the owner stopped answering) and `skew` (`newer` or `older` when the owner runs another SLICC version, else `null`); emit `tabs` when it changes.
An owner shows nothing.
A follower gets a quiet header light, "Another tab" (`[data-tabs][data-role]`, with `data-stalled` and `data-skew`; a dot on phones), info while connecting, and a notice while stalled or skewed, with its explanation as the tooltip.
While connecting, an empty chat says "Connecting to the tab running SLICC…" (`[data-connecting]`).
Skew, or else a stall, shows a warning banner at the top of every chat panel (`[data-tabs-notice="skew"|"stalled"]`, `data-skew`): "Another tab runs a newer SLICC. Reload this tab." with **Reload** (`data-action="reload"`, calls `reload()`), "Another tab runs an older SLICC. Reload the other SLICC tab.", or "Chrome paused the tab running SLICC. Switch to it to continue."
An `alone` tab shows only the brand and "SLICC is open in another tab." (`[data-tabs="alone"]`).

##### `approvals` (optional)

Later backed by: BIOS (the agent's policy: [slicc-agent](https://github.com/ai-ecoverse/slicc-agent#approvals)).
`list()` returns waiting `Approval`s; emit `approvals` when the list changes.
Every member is optional, so an older port keeps today's dialog.
An approval whose `kind` this build doesn't know shows neither a dialog nor a notice, so it waits until it ends and is never allowed from here.

**Sudo.** A `sudo` approval has `id`; `requester` (`kind` `agent` or `user`, `name`, optional `agentId` and `where`, such as a terminal's title); `command` (without `sudo`; bios joins the kernel's argv shell-quoted); optional `target` (the user to run as, shown as `sudo -u {target}` unless `root`); optional `cwd`; optional `verdict` (`{ level?: 1 | 2 | 3, aligned?: boolean, decision?: 'allow' | 'deny' | 'unsure', reason }`, the judge's view: `level` 1 routine, 2 changes permissions, 3 could harm the system; `aligned`, whether it serves what the owner asked for; `decision`, the older shape); optional `judging` (`true` while the judge runs) and `verdictError` (why there is no verdict); `createdAt`, `expiresAt` (epoch ms); `always` (with a level verdict, offer Always allow, covering the requester's user and this exact command; ignored without a level); and optional `stoppable` (`true` when the requester is a cone or scoop with a turn to stop).
With `decide(id, 'once' | 'always' | 'deny' | 'stop')`, which resolves once the decision is recorded and then drops the request from `list()`, the tab shows a warning alert dialog (`dialog[data-approval][data-kind][data-requester]`): "Allow sudo?", "{name} wants to run this with sudo[ in {where}]:" for an agent or "You ran this with sudo[ in {where}] (as {name}):" for a user, the command, "In {cwd}", the verdict, what Always allow does, "Denied automatically in m:ss." and how many more wait, with **Deny** (`data-action="deny"`, focused; Escape also denies), **Deny and stop** (`stop`) when `stoppable` is `true` on a request from an agent with an `agentId`, **Always allow** (`always`) when offered and **Allow once** (`once`).
A sudo request without a level verdict never offers Always allow, even when `always` is `true` (`decide(id, 'always')` is ignored for it); with a level verdict, `always` alone decides.
**Deny and stop** denies this request and stops the turn of the agent that asked. Being a deny, it needs neither the half second below nor the end of the command in view, and like every button it waits while another decision is pending; `decide(id, 'stop')` is ignored unless the live request is `stoppable`. An agent that doesn't know `stop` should reject it as an unknown answer. When the stop withdraws the agent's other waiting requests, emit `ended` with `withdrawn` for each in the same update that settles the stopped one, so they close silently and the next requester's shows.
A request with Deny and stop keeps one row when its buttons fit (Deny and Deny and stop at the start, Always allow and Allow once at the end), else breaks into two rows, Always allow and Allow once at the end of the second, the row gap as wide as the button gap.
While Always allow may still come (a sudo request with `always` and neither `verdict` nor `verdictError` yet), its place is kept hidden, so the verdict moves no button when it brings Always allow; a verdict that rules it out lets the place go, Allow once moves up if the buttons fit, and then waits the half second again.
Set `stoppable` in the same item as the requester, never later: it decides the layout. Other requests keep one row, Deny at its start and Allow once at its end.
For half a second (`arming`, in ms) after a request shows and after any change to its buttons (one appearing or going, enabled or disabled, relabelled or moving), no button click counts, Deny's included: a pointer click only when its press started after that half second, a keyboard click only after it, so a double-click or a quick second key can't answer the next request and a click aimed before Always allow appeared can't land on it.
The buttons are checked on every render, when they or the dialog change size, and on window resize, so a resize that moves them counts at once; `decide()` refuses anything but `deny` and `stop` for that half second too, and <kbd>Escape</kbd> denies at once.
A rejected `decide` shows its message in the dialog (`[data-error]`, `dialog[data-rejected]`) in place of the countdown, with only **Close** (`data-action="close"`, focused; Escape also closes), which moves on to the next request or closes the dialog.
Pass `decide` in every tab: the first decision wins.
When a request ends without a decision in this tab, emit `ended` with `{ id, reason }` and drop it from `list()`: `answered` (another tab decided) shows "Answered in another tab", `expired` "Sudo request timed out", each with the command and **Close** (`data-action="close"`, `dialog[data-gone]`), and `withdrawn` (the requester went away) closes the dialog silently.
Without `ended`, a request that leaves the list reads as expired past `expiresAt` and answered before it.
Without `decide`, each request is a warning notice in the chat panels: "Waiting for sudo approval", who asks and the command, and "It waits for the owner's approval. Denied automatically at {time}."

**Guests.** A guest request has `kind` `guest-message` (`text`, optional `attachments` of `{ name, mimeType, size }`) or `guest-tool` (`tool`, `summary`, optional `args`, the call's arguments as text, pretty-printed by the embedder, and `argsTruncated`, `true` when only a prefix came), plus `requester` (`kind` `guest`), `agentId`, optional `agentName`, `createdAt`, `expiresAt`, `always` (offer Always allow, a policy default the owner can change), and the optional `verdict`, `judging` and `verdictError` of a sudo approval, shown in the same block.
Its dialog (`[data-approval-kind]` on the body) reads "Allow a guest’s message?" with "{name} wants to send this to {agentName ?? 'this cone'}:", the text as plain text in a scrolling box (`[data-guest-text]`, never Markdown or HTML) and the attachments as name · type · size (`[data-attachments]`), or "Allow a guest’s tool call?" with "{agentName ?? 'This cone'} wants to run {tool} for {name}:" and the summary (`[data-summary]`), then the verdict.
When the summary is blank, the block shows the tool's name on its first line and then `args`, under the same end-of-command rule; with no `args` either, "This request has no details." (`[data-id="no-details"]`) and Allow as usual; with a blank summary and `argsTruncated`, Allow once and Always allow never enable and `decide()` takes only `deny`, saying "This request is too long to show in full, so it can’t be allowed." (`[data-allow-hint]`) while the args still show.
It offers **Deny** and **Allow once**, and, when `always` is `true`, **Always allow** (`always`) with the hint "Always allow lets {name} send messages to {agentName ?? 'this cone'} without asking again." or "Always allow lets {agentName ?? 'this cone'} run exactly this {tool} call for {name} without asking again."
`decide` gets no `reason` from the UI; a rejected `decide` shows inline (`[data-error]`) with only **Close**, as for sudo.
Ended guest requests read "Answered elsewhere", "Guest message timed out" or "Guest tool call timed out".
Without `decide`, the notice reads "Waiting for approval of a guest’s message" with "{name}'s message to {agentName} waits for the owner's approval.", or "Waiting for approval of a guest’s tool call" with "{agentName} wants to run {tool} for {name}, which waits for the owner's approval.", then "Denied automatically at {time}."

**Tray.** A tray request (`kind` `tray`, a `TrayApproval`) asks the owner before `slicc tray` hands out or changes this SLICC's join URL: `op` (`url`, `rotate` or `unlink`), `requester`, an optional `device` (`{ id, name }`, the device to unlink), `createdAt` and `expiresAt`.
It has no `always`: the dialog never offers Always allow for it, even with `always: true`, and `decide()` gets only `once` or `deny`.
Its dialog reads "Share this SLICC’s join URL?" with "{name} wants this SLICC’s join URL. Anyone with it can ask to link to this SLICC.", "Make a new join URL?" with "{name} wants a new join URL. Linked devices move to it, and the old one stops working.", or "Unlink {device.name}?" with "{name} wants to unlink {device.name} from this SLICC." ("Unlink a device?" and "…unlink a device from this SLICC." without `device`), then the countdown, **Deny** and **Allow once**.
Ended tray requests read "Answered in another tab" or "Tray request timed out", and a withdrawn one closes silently.
Without `decide`, its notice reads "Waiting for tray approval" with the same sentence, then "It waits for the owner's approval. Denied automatically at {time}."

**Secrets.** A secret request (`kind` `secret`, a `SecretApproval`) is a program asking for a secret through `/dev/sealed`: `mode` (`enter` when there is no live secret of that name, `reveal` when there is), `name`, an optional `prompt` (the program's own words, ≤ 200 characters, untrusted), `reveal` (the process gets the plaintext back too), `requester` (`kind` `agent` or `user`, `name`, optional `where`), `process` (`exe`, the resolved program file; `argv`; `cwd`; all from the kernel), `createdAt` and `expiresAt`.
`decide(id, 'deny')` cancels it in the vault, and the UI never sends `once` or `always` for it: the answer is given in the vault's frame. Send `ended` (`answered`, `expired` or `withdrawn`) only for a request that ended outside this tab: not for one this tab denied, nor one whose frame in this tab posted `done`.
Without `decide`, its notice (`[data-approval-kind=secret]`) reads "Waiting for a secret" with "{name} ran {exe}, which asks for a value for {secret}." ("You ran…" for a user, "…the plaintext of {secret}." for `reveal`), then "It waits for the owner's answer. Denied automatically at {time}."

**Clicks.** A click request (`kind` `click`, a `ClickApproval`) says a click in SLICC's tab can't be avoided, for the screen picker or the browser's own permission prompt: `subject` (`capture`, later `device`), `what`, `program` (the argv0), `requester`, `title`, `body`, `action` (the button label, such as `Choose what to share`, `Allow camera` or `Allow microphone`), `here` (`false` on a follower device, which can't give the click), an optional `device` (`{ id, name }`, where to click), `createdAt` and `expiresAt`.
It has no level, no verdict and no `always`. `decide(id, 'once')` comes from the action button, inside the click's user activation, so the embedder runs `getDisplayMedia`, `getUserMedia` or `requestPort` in it; **Cancel** and Escape send `deny`, and with `here: false` the UI sends only `deny`.
Ended click requests read "Answered elsewhere" or "Click request timed out" ("Cancelled because nobody clicked in time."), and a withdrawn one closes silently.
Without `decide`, its notice (`[data-approval-kind=click]`) shows its `title` and `body`, then "Click in SLICC’s tab on {device.name}. Cancelled automatically at {time}." ("Click in SLICC’s tab." without `device`).

**Capture.** A capture request (`kind` `capture`, a `CaptureApproval`) is a guest-tainted run asking to capture: `requester` (the guest), optional `agentId` and `agentName`, `detail` (`what`: `screen`, `camera` or `microphone`; `mode`: `still`, `video` or `audio`; optional `seconds`, `system`, `microphone` and `device`, a label; and `program`, the argv0), `createdAt`, `expiresAt`, `always`, and the guest items' `verdict`, `judging` and `verdictError`.
Its capture line reads, for example, "Record your screen for up to 10 seconds, with your microphone · media", "Take a photo with your camera (Desk camera) · media" or "Record your microphone until it’s stopped · media".
Its Always hint reads "Always allow lets {agentName ?? 'this cone'} record your screen for {name} without asking again. You still choose what to share each time." (the last sentence for the screen only).
Ended capture requests read "Answered elsewhere" or "Capture request timed out". Without `decide`, its notice reads "Waiting for approval of a guest’s capture" with "{agentName} wants to use your {what} for {name}, which waits for the owner's approval.", the capture line, then "Denied automatically at {time}."

**Extensions.** An extension request (`kind` `extension`, an `ExtensionApproval`) asks the owner to load a pi coding-agent extension package (a package's `pi.extensions`) inside the agent: `requester` (the owner, `{ kind: 'user', name }`), `name` and `version` (the npm package), `integrity` (the SHA-256 hex of the package's name, version, `package.json` and every module it loads, which the approval is pinned to), `registers` (plain text from a static scan of its code, such as `tools hello; events tool_call; APIs exec` or `no tools, events or APIs`), `dir` (where the package was found), `files` (every hashed file, `{dir}/package.json` first), `createdAt`, `expiresAt` and `always`.
Only a person answers it: it has no verdict, `always` is `false` and Always allow is never offered.
It never expires: the agent sends `expiresAt` `8.64e15`, it waits until answered or withdrawn (when the package changes, the agent asks again for the new hash), and no countdown or deadline shows.
Ended extension requests read "Answered elsewhere" or "Extension request ended", without "nobody answered in time".
While the vault scrubs it may publish a masked item under the same `id` (every text field `WAITING`, `files` `[]`) and replace it with the real one later.
Without `decide`, its notice (`[data-approval-kind=extension]`) reads "Waiting for approval of a pi extension" with `{name}@{version} · sha256 {first 12 hex}` and "Found by a quick scan of its code: {registers}. It may register more." (or "Package details aren’t available." without a full identity), then "It waits for an owner device to answer.", with no deadline.

**History and Run now.** The optional `history()` returns every request the agent keeps, pending and settled, newest first, as `ApprovalRecord`s; emit `history` with the new list when any record changes. With `history`, the Approvals panel is offered.
A record is `{ approval, state, reason?, decidedBy?, device?, decidedAt?, answer?, run?, runnable? }`: `state` is `pending`, `approved`, `rejected`, `unanswered` (nobody answered; `reason` `timeout`) or `withdrawn`; `decidedBy` and `device` name who settled it and where, `decidedAt` when (epoch ms); `answer` is `once` or `always` for an approved one.
`runnable` is `true` when Run now may run a timed-out sudo request, `{ reason }` (a sentence such as "Thaw harbor first.", "Run it again in the terminal." or "Needs slicc-kernel protocol 1.16 or later.") when it can't, and left out when Run now doesn't apply.
`run?(id)` runs a timed-out request now, as the owner (resolve once the run is recorded as `starting`; reject with a sentence such as "This request is already running."), and `stopRun?(id)` stops a `running` run, or a done or stopped run that still has `survivors`; pass them on owner devices only.
A record's `run` is `{ state, by, device?, at, pid?, status?, signal?, endedAt?, error?, stdout?, stderr?, survivors? }` (`ApprovalRun`): `state` is `starting`, `running`, `done`, `failed` (it never ran; `error` is the kernel's sentence) or `stopped`; `stdout` and `stderr` are its output files' paths; `survivors` the pids still alive as the target user after the leader exited. A run keeps the record `unanswered`.

##### `live` (optional)

Later backed by: BIOS.
`items()` returns the `LiveItem`s, what is live in SLICC now (a recording, later an open serial port): `id`, `kind` (free text: `screen`, `camera`, `microphone`, later `serial`), `label` (such as "Recording screen"), `what` (may be empty), `asker`, `since` (ms), optional `endedAt` (ms, once the item has finished; leave it out for a live chip) and `action` (`{ label }`, such as "Stop" or "Dismiss"); emit `items` when the list changes. `act(id)` runs the item's action.
`<slicc-app>` shows `<slicc-live>` under the header when the port is there: nothing while `items()` is empty, else one chip per item, stacked (`[data-surface=live]`, each chip `[data-id]`): a red dot, then "{label} · {what} · {asker} · m:ss" (`what` left out when empty), ticking once a second from `since`, and a quiet button with `action.label` (`data-action="live-act"`) that calls `act(id)`.
With `endedAt` the chip carries `data-ended`, a neutral dot with no pulse, and "Ended" in place of the timer (frozen from `endedAt`), and keeps the act button (bios labels it **Dismiss** and removes the item); the strip ticks only while an item has no `endedAt`.
On phones (`compact`) a live chip keeps only the dot, the label and the button, and an ended chip also "Ended".
Spectrum doesn't rewrite `label`: bios owns that wording, in the past tense for ended items ("Recorded microphone").

##### `capture` (optional)

Later backed by: BIOS (page modules behind the same Camera / Microphone / Screen switches and live chips as programmatic capture).
A person's click in the composer is the intent: no agent consent and no click item; Chrome's own prompt still applies.
`record(kind)` starts inside that click (`kind` `'audio'` or `'video'`) and resolves with a `Recording` (`stop()`, `cancel()`, `finished` resolving to `{ blob, mimeType, name, durationMs }`); it rejects `NotAllowedError` (denied or a switch off) or `NotSupportedError`. The live chip's Stop is `stop()`; `cancel()` discards.
Optional `kinds` lists what the port can record (`'audio'` | `'video'`); the composer shows **Record video** only when `'video'` is listed, and **Record audio** whenever the port is present.
Optional `still()` takes a screen still (`{ blob, mimeType, name }`) for **Take a screenshot**, under the Screen switch and a short "Taking a photo" live chip.
Attachments are made from the blob as from an upload.

##### `switches` (optional)

Later backed by: BIOS.
`list()` returns the `Switch`es (`key`, `label`, `on`), in order; emit `switches` when they change. `set(key, on)` turns one on or off.
Settings shows them under "Capture and devices", one switch each (`[data-surface=switches]`, each `sp-switch[data-id={key}]`), with "Programs and linked devices can use only what’s on here. Turning one off stops what’s live under it."; without the port, or with an empty list, the section isn't there.

##### `vault` (optional)

Later backed by: BIOS, on [slicc-vault](https://github.com/ai-ecoverse/slicc-vault#types-for-bios-and-spectrum).
The vault's view for SLICC, typed after `@ai-ecoverse/slicc-vault`: spectrum re-declares the types it uses, and `compat/vault.ts` checks that the pinned package's types fit them (`Requester`, `ValueConfig`, `ValueEvent`, `EnterResult` and, the other way, `ValueMessage` and `EnterOptions`).
`status()` returns the `VaultStatus` (`locked`, `lock`, `scrub`, `waiting` requests, and optional `exportedAt` and `backupReminder`) or `null` while loading, and `list()` the `VaultList` (`secrets` as `SecretView`s, `refused` rules, `exits`, and the first `audit` page with `auditMore`) or `null`.
Emit `status` and `list` when they change (bios re-lists after the vault's `changed` events), and `availability` when the optional `availability()` (`connecting`, `waiting`, `locked` or `ready`) changes.
`audit(before?, limit?)` resolves with an older `AuditPage` (`before` is a `seq`).
The optional page ops each hide their control when missing: `put(name, value, request?)` (a value request's `put` must use its `name`), `cancel(request)`, `remove(name, kind?)`, `restore(name, kind?)`, `import(kind, bytes, { password?, pick? })` (a `pick` stage, then `done`), `export(passphrase)` (the bundle's bytes), `lock()`, `dismissBackupReminder()` and `endpoints({ add?, remove? })`.
`endpoints` registers or takes back the URLs a page-sealed credential may be filled on (each an `EndpointSet`, `{ model?: [{ name, url }], mcp?: [{ server, url }] }`, a model URL bound to one record by name), checks the whole change first (`EINVAL` changes nothing) and rejects with a sentence; it may answer `{ insecure: true }` (`VaultEndpointReply`) for a model URL that is `http:` on a private network or the tailnet. Settings registers them itself, never through the agent.
`settings(name, kind, settings)` replaces a record's tenant settings as a whole without touching its key; `put`'s options take the same `settings` on a first save.
They reject with a `VaultFailure`, an `Error` with an `ErrorCode` `code` (`isVaultFailure` from `/ui`) and an optional `ErrorCause` `cause`, matching the pinned slicc-vault's stable refusal causes.
`ErrorCode` includes `EIO`; `ErrorCause` includes `oauth-reauth-required` and `oauth-refresh-failed` for vault-owned kernel OAuth refresh grants, `config-entry` for a secret whose `[secrets]` entry was dropped or names another placeholder, and the `forward` causes `value-in-url`, `mcp-scope-uncertain`, `request-invalid`, `body-too-large`, `scrub-unavailable` and `vault-error`, which read by their `code` or the vault's message; `isPolicyPaused` identifies only `policy-paused`.
The vault's `classify` page op, its `ClassifyResult` and the `status` `capabilities` are bios's: the port has none of them.
Values go to the vault only through `put`, never through another port.
`button()` returns a new `VaultButton`, `{ element, post(message), listen(fn) }` returning an unsubscribe: bios wraps the vault's `button.html` frame and its postMessage protocol, and spectrum only sends `ButtonMessage`s and receives `ButtonEvent`s.
The passkey lock (unlock and protect) happens in the vault's own popup, which only a click in that frame can open.
Each surface acts on a `vault-value` event only when it comes from the field of the request still open there (and, when it names one, for that request), so a late or stale `done`, `gone`, `error` or `escape` changes nothing.
The optional `enter(options)` opens a page-started value request (`EnterOptions`: `name`, optional `kind` (`secret`, `model` or `mcp`), `provider`, `server`, `settings` and `replace`) and resolves with `{ request }`; the vault checks the name and binding, refuses an existing live record without `replace` (`EEXIST`), takes the value only in `valueFrame(request)`, and ends it with `cancel(request)` or after 5 minutes. Spectrum then never holds a value, and calls `put` with one only without `enter`.
The optional `valueFrame(request)` returns a new `VaultValueFrame` for an `ask` or `enter` request, `{ element, post(message), listen(fn) }` like `button()`, wrapping the vault's `value.html` frame. spectrum sends only `ValueMessage`s (`op: 'value'` with the request and a `ValueConfig`, and `op: 'focus'`) and receives only `ValueEvent`s (`ready`, `size`, `focus`, `done { request, state: 'sealed', name?, placeholder?, record? }` or `done { request, state: 'allowed' }`, `gone { request, state }`, `error { code, message }`, `escape`).
The value is typed in that frame, and a reveal is allowed only by a click there, so the page never holds the value or the consent.
An `ask` request in `status.waiting` also carries `mode`, `reveal` and `requester` (`{ kind, name?, where?, exe, argv, cwd, tty, stdin }`); Settings › Secrets lists it with Cancel request only, and `RequestState` includes `withdrawn`.

##### `guests` (optional)

Later backed by: the tray hub ([slicc-agent's guest seats](https://github.com/ai-ecoverse/slicc-agent#guest-seats)).
Guest seats on a cone.
`list()` returns the `GuestSeat`s (`id`, `label`, `agentId`, the cone, `createdAt`, `expiresAt` or `null`, `gates`, `connected` and `pending`, how many of their messages or tool calls wait for review); a revoked or expired seat leaves it at once. Emit `seats` when it changes.
`mint(agentId, { label, expiresAt, gates })` resolves with the `seat` and its `url`, which the panel shows once and never keeps, and `revoke(id)` ends a seat; both reject with an `Error` whose message is a sentence to show.
The hub caps `expiresAt` at 30 days.
`gates` (`{ messages, tools }`) are fixed at mint, so changing them means revoking and minting again; each is a `GuestGate`:

- `user`: the owner approves each one, from any of their devices, with or without Control (the invite reads "You approve each one" with "Any of your devices can approve, with or without Control.");
- `cone`: the shared cone itself decides (messages only unless `gates()` offers it for tools);
- `agent`: the automatic check decides by the owner's intent and asks a person when unsure;
- `scoop:<name>`: that scoop decides;
- `off`: no review, messages go straight in as follow-ups and tool calls run without review (messages only unless `gates()` offers it for tools).

The optional `unavailable()` returns a sentence when seats can't be minted here (no tray hub), or `null`; emit `unavailable` with it when it changes.
The optional `gates()` returns the policy's allowed choices, `{ messages, tools }`, each a list of `GuestGate`s in display order, where `scoop:*` means each of the cone's scoops; the owner can change them, and without it the invite offers the lists above.
`mint` always gets a concrete gate, never `scoop:*`.
With this port the Network panel is offered even without a `network` port (on a follower, say), showing only Guests.

##### `seat` (optional)

Later backed by: slicc-agent.
Only on a guest's page: the `Seat` (`id`, `label`, `agentId`, the shared cone, `expiresAt` or `null`, and `gates`) the guest joined with.
While it's set, `<slicc-chat>` and `<slicc-composer>` are in guest mode.
The guest's model lists only the cone, its `messages()` are the cone's transcript, `send(cone, text)` proposes a message, and every other method rejects with `EACCES`; the UI calls none of them.

##### `support` (optional)

Later backed by: the host's backend, in front of the Opspile portal integration API (`/integrations/portal/v1`); the browser never calls Opspile or holds its credentials.
`status()` is `{ state, identity?, org?, channel?, audience?, detail?, request?, reason? }`: `state` is `signed-out`, `signing-in`, `loading`, `ready`, `offline` (the last list stays, `detail` says why) or `not-enrolled` (signed in, but that organization or person isn't enrolled); `identity` and `org` name who is signed in and for which organization, `channel` the customer's channel and `audience` who can read it. Emit `status` when it changes.
With `not-enrolled`, the optional `request` says what became of the access request the sign-in made: `pending` (it waits for Adobe's approval) or `declined`, with an optional plain-text `reason` its admin wrote for the customer. Opspile answers `403 {"error":{"code":"not_enrolled","request":"pending"}}` or `{"error":{"code":"not_enrolled","request":"declined","reason":"…"}}`; without `request` nothing was captured (an assertion host, scope denial, a profile without `ownerOrg`, an existing member row, or the capture limits), and the card shows only `not-enrolled`. A declined request opens again 30 days after the decline, so a later sign-in can answer `pending` again.
The optional `signIn()` signs in explicitly (in SLICC with Adobe IMS, where the user picks the organization, which decides the customer) and `signOut()` signs out; both reject with a sentence to show. A host whose users are already signed in leaves them out and starts past `signed-out`.
`threads()` returns `SupportThread`s (`id`, `title`, `lastActivity` in epoch ms, `resolved`, `unread`) newest first, and `unread()` how many have unread messages; emit `status` and `threads` when they change, and `thread` with an id when that conversation changed, so an open one reloads.
`thread(id)` resolves with a `SupportConversation` (`id`, `title`, `resolved`, `messages`: `id`, `at`, `author` `customer` or `support`, `name`, `body`, `edited?`, `deleted?`), with no read acknowledgement; `read(id, through)` acknowledges up to that message.
`create({ key, title, body, topic? })` (the title and body the panel derives from one message, see `<slicc-support>`) and `reply({ key, thread, body })` resolve with the new `id`, or reject with an `Error` whose message is a sentence to show; the same `key` and input must return the original id. The optional `topics()` lists `{ id, label }` topics.
The port polls, keeps cursors and resets for another account or member; none of that reaches the UI.

##### `previews` (optional)

Later backed by: the agent, which fetches pages through its own network route.
`preview(url)` resolves with a `LinkPreview` (`{ url, title, description?, site?, kind?, image?: { src, width?, height?, alt? }, large?, favicon?, author?, published?, size?, mediaType?, detail? }`) or `null`; `kind` is `page`, `article`, `video`, `post`, `image`, `file`, `package` or `repository`, `large: false` keeps a small image out of the card, `published` is an ISO date and `size` bytes.
The chat asks only about URLs that may unfurl (see `<slicc-chat>`) and keeps every answer for the life of the port, so the port should apply the same rules itself and cache as it likes.
Image and favicon `src`s should be `blob:` or `data:image/…` URLs the port fetched, so the page never loads third-party images; `https:` ones are shown too.
Without the port, or with `linkPreviews: false`, there are no cards, and Settings has no **Show link previews** switch.

##### `follow` (optional)

Later backed by: BIOS.
Only on a follower page, a SLICC that shows another SLICC's agent over a link.
`state()` returns the `FollowState`: `owner` (its display name), `link` (`connecting` for the first connection, `connected`, `reconnecting` after a dropped connection, `unlinked` when the owner unlinked this device, or `failed`), `access` (`{ view, control, terminal }`, what the owner allows this device), an optional `name` (this device's name on the owner, for the waiting page), an optional `error` (shown when `failed`) and an optional `refused`.
`refused` is the agent's sentence while the owner's agent won't take this device, such as another agent version; clear it once a follow session connects.
While it's set and `link` is `connected`, the follow light is neutral and reads "Can’t follow {owner}", its popover shows `refused`, the chat has no watch-only note for it (the embedder shows the warning; an agent port's own `readOnly` sentence still shows), and the page stays read-only with terminals off, even with Control.
Emit `follow` when it changes.
Connected without `view` means waiting to be allowed.
`leave()` forgets the link and the optional `retry()` tries again from `failed`.
Pass only the surfaces a follower has to `<slicc-app>` (agents, chat, terminal and settings) and leave out `network`.

#### Dummy model

`createDummyModel(options)` from `/dummy` is an invented SLICC for design work, screenshots, tests and CI's review browsers; the `/ui/` test page takes each option as a query parameter, so `createDummyModel({ approvals: 'level-3' })` is `/ui/?approvals=level-3`.
Its fixtures are invented: a small forecast API called harbor, with cones, scoops, a conversation per agent, pending changes (one binary, without a diff), browser tabs and accounts. Its only sprinkles are SLICC's own: `welcome` (the onboarding wizard, as a dip in the sliccy cone) and `suggestions`, copied from `slicc` (`packages/vfs-root/shared/sprinkles/`, commit `aa29784`) with their comments stripped, as is the sprinkle theme in `src/app/sprinkle-theme.css`; `suggestions` reads the invented `/home/.gelatiere/suggestions.json` through the bridge, and there is no `/home/.welcomed`, so `welcome` starts its wizard.
Fixtures stay stable for inspection, times are relative to page load, and each scenario's port has a `setScenario()` (or a setter such as `setLinks`, `setReadOnly`, `setStarting`, `setHold`) to switch it live; fixtures and `Dummy*` classes are exported from `/dummy`.
Dummy actions only change fixture state: Restart agent and Reload never restart a real process or reload the browser.

**Page parameters.** `?delay=` sets the tick in ms (default 30; keep `delay=0` for screenshots), `?color=light|dark|system` the theme, `?without=<ids>` (comma-separated surface ids) starts without those surfaces, and `?replay` starts the long replay on load.

**Cones.** `kitchen-sink` holds every kind of message, content and lick in one conversation, for design work and screenshots: its tool runs carry invented labels that `toolLabel` answers after a short pause (keyed by the run's first call's title; one is long enough to be cut), `stepLabel` answers for scripted calls that carry a `label` and `null` for the rest, each reply takes about 20 seconds so streaming states can be looked at, its tool turn has two runs and a standalone tool message with URL, file and plain commands in every state, two browser tabs carry invented `data:` favicons, "Here is where things stand." ends with a `media` call that waited for a click in SLICC's tab (`k-media`), and it ends with a start and an end `sudo-run` lick for `apr-exit`, the second with `severity: 'warn'`.
The harbor cone has scoops and ends with three `scoop-notify` licks: amber-heron's, finished with a `summary`, a markdown body and a `report` at `/shared/scoop-notifications/amber-heron.md`; grey-tern's, failed, with no summary; and salt-gull's, only the bracketed line. release-notes has severity licks, and inbox-triage and release-notes have unread counts.
Replies are scripted by keyword: replay, dip (a Cache TTL card), composer or deploy (asks where to deploy in a composer dip, `deployAsk`), toolbar (adds Harbor tools to the top bar, `harborTools`), debug or investigate (seven commands in one reply, so its status grows a step at a time), tests, fix or add, open or docs, files, search or grep (runs a search), and anything else; their tool calls act on the other ports (an edit writes a file and shows up as a pending change).
Replay plays a longer run across ten replies, with long commands whose arguments stream in and tool-only replies in a row, for checking that past messages never move down.

| Option | Values | What it gives |
| :--- | :--- | :--- |
| `agent` | `starting`, `waiting`, `disconnected` (default `ready`) | No agents at first. `starting` and `waiting` set `starting()` to "SLICC is installing its agent." with an info notice without a close button (`[data-notice="starting"]`); `disconnected` keeps it `null` with no notice. `starting` brings the cones after 100 ticks; the others wait for `model.agent.arrive(...ids)`; `ready()` resolves once every withheld agent has arrived. |
| `readonly` | `version` | The agent port read-only with "Watch only. The SLICC you follow runs a newer version. Update this one to send prompts.", and a warning notice without a close button (`[data-notice="readonly"]`) in place of any other; `model.agent.setReadOnly(null)` ends it. |
| `follow` | `connecting`, `waiting`, `watch`, `control`, `full`, `reconnecting`, `unlinked`, `failed`, `refused` | The page follows SLICC on quay-studio: waiting to be allowed, View only, View and Control, everything, and so on; `failed`'s Try again connects with everything allowed, and `refused` has everything allowed but another agent version. `/ui/` then leaves out the network port and offers only agents, chat, terminal and settings; Leave counts in `model.follow.left` and drops `?follow=`. |
| `tabs` | `owner`, `follower`, `connecting`, `stalled`, `newer`, `older`, `alone`, `off` | A tabs port in that state; Reload reconnects and becomes a follower. |
| `older` | `paged` | Holds back all but the last six messages of every conversation; `older` brings back four at a time after 10 ticks (`olderTicks`), `paginate(keep, size, ids?)` holds them back again, `failOlder(times)` makes loads reject, and `olderCalls` lists them. |
| `hold` | `waiting`, `locked`, `off` | The agent holds two tool results; a `locked` hold clears when the dummy vault unlocks. |
| `import` | `v6`, `again`, `fail`, `cancel-check` | `importProfile`: any zip previews an invented www.sliccy.ai export (3 cones, 14 scoops, 2 frozen, Anthropic and OpenAI to sign in again, 2 mounts, a flagged `files/cones/cone/.env`) and imports 3 frozen cones with `v6: true` and the report `/root/v6-import-2026-10-18.md`; `again` starts after an earlier import, `fail` rejects with "That zip isn’t a SLICC 6 profile export.", `cancel-check` checks slowly. |
| `asks` | `long` | A pending sudo request with a seven-line command in kitchen-sink (`k-long`). |
| `approvals` | `agent`, `user`, `many`, `follower` (no `decide`), `fail`, `soon` (expires in 24 s), `elsewhere`, `withdrawn`, `secrets`, `judge-denied`, `level-1`, `level-2`, `level-3`, `checking`, `no-verdict`, `legacy`, `long`, `controls-cr`, `controls-lf`, `controls-place`, `controls-cwd`, `stop` | Waiting sudo requests: from an agent or a terminal user, three in a row (the last as `www-data`), answered in another tab or withdrawn after a few seconds, a copy over `/etc/fnox/config.toml`, one per verdict level (`level-1` with Always allow), `judging`, a `verdictError`, an older agent's level-less `unsure` decision, a seven-line command ending in `curl … | sh`, control characters in the command, requester, place, target or cwd, and (`stop`) four requests, three `stoppable`, where `decide(id, 'stop')` withdraws the same agent's other sudo and capture requests in one update. |
| `approvals` | `guest`, `guest-follower`, `guest-always`, `guest-args`, `guest-empty`, `guest-truncated` | Guest requests from Seat 2 (Mara): a message with attachments, a tool call with a deny verdict and a message whose `decide` rejects; the same without `decide`; a `read_file` call with `always: true`; a blank-summary `write_file` call with seven lines of `args`, none, or a truncated prefix. |
| `approvals` | `tray`, `tray-url`, `tray-rotate`, `tray-unlink`, `tray-expired`, `click`, `click-remote`, `capture`, `extension`, `extension-masked` | Tray requests from sliccy (share, rotate, unlink Kitchen tablet, all three, or one that times out); a click request (`here: true`, or `false` on Studio Mac); a guest screen capture with a level 2 verdict; an extension request for `pi-harbor-tides@1.4.2` (registers `tide_table` and `harbor_log`, listens for `tool_call`, uses `exec`, three hashed files), or the same masked. |
| `approvals` | `history` | `history`, `run` and `stopRun` with one record per state (`apr-open`, `apr-once`, `apr-always`, `apr-denied`, `apr-withdrawn`, runnable `apr-late` and `apr-moved` (whose run fails), unrunnable ones, `apr-running`, `apr-done`, `apr-exit`, `apr-survivors`, `apr-failed`). Run now walks `starting`, `running` (pid 812 on) and `done` after 100 ticks, writes output files and licks the requester's chat at start and end; `past.runTicks = null` keeps a run going until `past.finish(id)` or Stop. Decisions land in `model.approvals.decisions`, and `model.approvals.end(id, reason)` ends a request. |
| `live` | `screen`, `both`, `ended` | A live screen recording by sliccy, plus Seat 2's desk microphone via docs-pass, or that microphone chip ended. |
| `switches` | `capture` | Camera, Microphone and Screen switches, all on. |
| `capture` | `on`, `audio`, `deny` | A capture port with fake media, driving `live` when that port is on too. |
| `vault` | `empty`, `secrets`, `policy` (alias `notice`), `locked`, `paused`, `warnings`, `request`, `backup`, `waiting`, `purged`, `session`, `endpoints-fail`, `off` | An invented vault: none, or five secrets with a paged activity log, a refused rule, locked with a waiting request, a missing policy file, policy warnings, a `fnox set` request, a due backup, one that hasn't answered (`arrive()`), `endpoints` audit entries, `session` entries, or a refusing `endpoints`. It runs every op with the vault's checks, keeps only names, answers ENOTSUP for six ops and EACCES for value ops while locked; `model.vault.fail(code, message)` fails the next op; `entry: 'frame'` (`?entry=frame`) adds `enter` with a stand-in value frame. |
| `accounts`, `login`, `providers`, `transport`, `mcp`, `servers` | `dual`; `fail`, `code`, `url`, `lookalike`; `none`, `all`; `none`; `moved`, `states`; `owner`, `view-only`, `refuse`, `fail` | Account scenarios: a provider that signs in or takes a key (Lumen AI); sign-ins that fail, show a device code, a sign-in page, or a lookalike host; no provider connected, or 15 invented providers with `providers()`; no CORS-free transport (`setTransport()` changes it live); a moved MCP server, or one server per MCP state plus a plugin's servers; and add and remove server methods taken away, refused or failing. Each `connect` is recorded in `settings.connects` with whether it had user activation. |
| `updates` | `boot`, `starting`, `current`, `available`, `restart`, `failure` | Install / Update rows; `setScenario('current')` completes boot. |
| `packages` | `mixed`, `empty`, `fail`, `user`, `elsewhere`, `npm`, `checking`, `offline`, `off` | Optional packages in every state, including pins and additions, copies installed elsewhere, the catalog as npm sends it (with a hostile `homepage`), and npm checking or unreachable. |
| `beta` | `offered`, `installed`, `blocked`, `failed`, `off` | Developer mode with an agent at 6.6.0 certified and 6.13.5 on npm. |
| `mounts` | `mount`, `cancel`, `fail`, `needs` | The optional mount members, mounting invented files at `/mnt/photos`. |
| `network` | `ok`, `limited` (default), `failing`, `off` | The route through slicc on this computer, the page fetch with CORS failures, or none; `?network=off&guests=on` gives the guests-only Network panel, on the follow page too. |
| `tailnet` | `off`, `needs-login`, `running`, `failed` | An invented tailnet: a `tskey-` auth key signs in, two online exit nodes and one offline. |
| `links` | `none`, `preparing`, `linked`, `reconnecting`, `exit`, `prompt`, `denied`, `remote`, `followers`, `pairing`, `pairing-notray`, `forgotten`, `outdated` | Linked devices: quay-studio, pier-nuc and dock-builder with shared folders, an exit, held traffic, Local Network Access prompts, remote control, followers (`followers` adds bay-laptop, reef-phone and tide-tablet), pairing (`pairComputer` takes a URL with `#slicc-pair=`, a URL containing `fail` fails), and devices that need pairing or updating. |
| `leaders` | `connected`, `failed`, `unlinked`, `disconnected`, `two` | Leaders this SLICC follows (cove-studio, marsh-desk). |
| `guests` | `on`, `none`, `unavailable`, `fail`, `policy` | Guest seats (Seat 1 Mara on sliccy, Seat 2 Ole on harbor), none, no tray hub, a failing `mint`, or a `gates()` policy. |
| `changes` | `files` (default), `git`, `nogit` | A git `changes` port with repositories, or git unavailable; every accept and revert lands in `model.files.received` with its `handle`. |
| `notices` | `storage`, `mixed`, `fail`, `off` | Invented notices with actions. |
| `browser` | `idle` (default), `driving`, `off` | A history of invented actions (some with intents), two driven tabs with frames, or no tabs. |
| `sprinkles` | `builtin` (default), `cones` | Sprinkles of other cones. |
| `memory` | `legacy` (default), `agent` | Scopes as slicc-agent sends them, with UUID ids. |
| `monitor` | `agent` | The agent's Tasks, Processes and Recent problems sections and its Running vital. |
| `budget` | `plain` (default), `adobe`, `xai` | The tray budget's `provider`. |
| `support` | `on`, `signed-out`, `sign-in-fail`, `empty`, `loading`, `offline`, `not-enrolled`, `pending`, `declined`, `fail` | An invented support channel, Mill support for Paper Mill, with three requests and three topics; writes keep receipts by key and get an answer after `answerTicks` (40). |

`createGuestModel({ seat, history })` (the `/guest/` page, with `?seat=`, `?history=` and `?color=`, shows `<slicc-chat>` alone) is a guest's model on sliccy for Seat 2 (Mara): `seat` `review` gates messages through the host (a sent message waits in `queue()` and is declined), `reject` through the automatic check (`send` rejects), `off` takes them as follow-ups, and `expiring` reviews with a link that ends in a few hours; `history` `on` has an invented transcript with every kind of turn, `none` starts empty, and `twin` adds a message from another seat with Mara's label.
Every other method, and every other port's, rejects with `EACCES` and is recorded in `model.refused`.

#### Kernel model

`@ai-ecoverse/slicc-spectrum/kernel` (`dist/slicc-kernel-model.js`) backs the sections that work without an agent:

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

- **`KernelFiles`** lists the OPFS root as the tree, reads and writes files through the OPFS API (`readBytes` returns the OPFS `File` blob), and removes them recursively.
  Each write or removal, once committed, posts one `postFsNotice` from `@ai-ecoverse/slicc-kernel/meta`, so the kernels on that root and their watches hear it: a write names the file and, for every directory or file it had to create, that name and its parent; removing a file names it and its parent; removing a folder names the folder in `trees` and its parent in `paths`; a write that fails partway names what it did create. `metadata` is the kernel's `metadata` option (default `slicc-kernel`). The paths are the tree's, so `root` must be the kernel's root.
  Directories in `skip` show up but aren't scanned; paths in `hide` (and everything under them) don't show up at all.
  `start()` rescans when a `FileSystemObserver` record touches something the tree shows: at once after a quiet `interval` (default 2000 ms), then at most once per `interval`; records only inside `hide` paths or below `skip` folders start no rescan, and where the browser can't observe OPFS it rescans every `interval` ms. A rescan that finds changes emits `files` and a `file` per changed file, so open tabs follow what the terminal writes.
  Without an agent there are no pending changes.
- **`KernelTerminals`** opens `bash -i` (or `argv`) in `cwd` (default `/home`) as `user` (default the kernel's, `root`) through `kernelBackend`, one session per terminal, as many as the user opens; `open` (default 1) is how many it starts with.
- Everything else is idle (`IdleAgent`, `IdleBrowser`, `IdleMemory`, `IdleMonitor`, `IdleSprinkles`, `IdleTray`, from `idleModel(storage)`): empty lists, and actions that need a backend throw; leave their surfaces out of `surfaces`.
  Settings are kept in `storage` under `slicc-agent.settings` (exported as `settingsKey`), the agent's key, so the theme chosen in the app is the one the page boots with; when that key is missing they are read once from `slicc-ui.settings`.

Each section is its own port, so an embedder can mix real and dummy per section, for example `{ ...createDummyModel(), files: new KernelFiles(root) }`.

`<slicc-file-view>` has **Edit**: the file opens in a plain text area, and **Save** or `Mod+S` writes it through `files.write`; `Escape` cancels.

#### Distribution

The UI is ESM with code splitting: `slicc-ui.js`, `slicc-dummy.js` and `chunk-*.js` next to them in `dist/`, with no bare imports, so the folder can be served as plain files from OPFS; dockview's ESM build has no CSS, so the build takes it from dockview's UMD bundle.
`dist/` is about 130 files and 7 MB of JavaScript.
Types are in `dist/types/ui.d.ts`, `dist/types/dummy.d.ts` and `dist/types/kernel.d.ts`, exported as `@ai-ecoverse/slicc-spectrum/ui`, `/dummy` and `/kernel`.
`@pierre/diffs` highlights with [`@pierre/highlights`](https://diffs.com/highlights) (`preferredHighlighter: 'highlights'`), whose lexers for every language it knows (about 80, so not ini, dotenv, nginx or CSV, for example, which show as plain text) are in one WebAssembly module inside `dist/`, so nothing loads from a CDN and highlighting works offline.
Shiki stays out of `dist/`: the build replaces `shiki` and `@shikijs/*` with a module that throws.
The themes are `slicc-light` and `slicc-dark`: Pierre Light and Pierre Dark with every syntax colour shaded until it keeps 4.5:1 on the code background, on the added and deleted line tints, on the changed-word highlights inside them, and on the background of a code block in chat markdown.
Fenced code in chat, memory and release-notes markdown (`pre.code[data-lang]`) highlights with the same highlighter and themes, tokenized straight into the `<pre>`: text nodes inside `<span style>` runs coloured with `light-dark()`, so they follow the surface's `color-scheme`, with no line numbers, so selecting a block copies exactly its source.
While a reply streams (`markdown(text, { streaming: true })`), a block shows as plain text and highlights once its closing fence arrives; a fence that never closes highlights when the reply stops streaming; the WebAssembly module and themes load on the first such block, which stays plain text until they have.
A block with no language, an unknown one, `text` or over 100,000 characters stays plain text, and a line of 1,000 characters or more is one run in the text colour.
The build fails if React is bundled: `@pierre/trees` lists React as a peer dependency, so npm installs it, but its `web-components` entry runs on Preact.

#### dockview notes

- Keyboard navigation (`keyboardNavigation`) needs dockview-enterprise, so `<slicc-dock>` implements <kbd>F6</kbd> and <kbd>Ctrl</kbd>+<kbd>]</kbd>/<kbd>[</kbd> itself.
- A floating group with a border (`--dv-floating-border`, which dockview's own light theme sets) grows by twice the border width on every save and restore, so the theme draws the edge with a box shadow instead.
- Activating a panel that is already its group's active panel doesn't remount its content, so `<slicc-dock>` remounts on `focusPanel` / `reveal` in that case, and Lit panels re-read their model and a terminal reconnects at the laid-out size.

## Development

```sh
npm install
npm run lint
npm run test:file -- test/integration/ui.test.mjs
npm test
```

`npm test` builds `dist/`, installs Chrome for Testing with `slicc-cdp install-browser` and runs the integration tests over raw CDP (headless on a developer machine, with a window on CI) through the [harness from slicc-shared-web](https://github.com/ai-ecoverse/slicc-shared-web#integration-test-harness), against a fake backend (`test/integration/page/fake-backend.js`).
Each test file gets its own Chrome, so `npm test` runs two files at a time unless `TEST_CONCURRENCY` says otherwise (CI sets 4), under `nice -n 10`.
`npm run test:file -- <files>` builds `dist/` and runs only the given files, one at a time: that is the local loop, and the full suite is for CI.
It writes CPU profiles, screenshots and console logs to `artifacts/`, and V8 coverage of `dist/` to `coverage/` only with `SLICC_COVERAGE=1`.
The test page is served cross-origin isolated (COOP/COEP), as slicc-kernel requires; `npm start` serves it on port 8080, with the UI at `/ui/`.
`test/integration/kernel.test.mjs` runs `bash -i` end to end on `@ai-ecoverse/slicc-kernel` (a pinned dev dependency), with `@ai-ecoverse/wasm-bash` and `@ai-ecoverse/wasm-coreutils` installed into OPFS by the page (`/kernel.html`); `kernel-ui.test.mjs` boots `<slicc-app>` on the kernel model (`/kernel-ui/`); `ui.test.mjs` covers the shell, the layout, streaming, themes and the keyboard, with screenshots in `artifacts/ui/`.

The Biome, TypeScript, lefthook, Renovate and CI configuration comes from [slicc-shared-web](https://github.com/ai-ecoverse/slicc-shared-web#rules-every-repo-follows), which also provides the `slicc-lint`, `slicc-lint-comments`, `slicc-agents-md`, `slicc-no-unit-tests`, `slicc-unit-cover` and `slicc-diff-cover` commands behind `npm run lint` and the pre-commit hook.
`npm install` runs its `slicc-install-hooks` (a no-op on Windows), which sets the shared `core.hooksPath` to `.githooks` and installs lefthook into each worktree's own `node_modules/.git-hooks`; the committed shims in `.githooks/` run that hook, and fail with "run npm install" in a worktree that has none.

Unit tests live in `test/unit/`, which is gitignored: each change brings fresh unit tests for its own lines, and they are never committed.
The pre-commit hook runs them in Node against happy-dom under monocart and fails the commit unless the staged lines in `src/` are fully covered (`slicc-unit-cover` runs the unit tests the change reaches, then `slicc-diff-cover`, which runs `diff-cover --fail-under 100` and needs [uv](https://docs.astral.sh/uv/)).
`npm run test:unit` uses this repo's `mcr.config.mjs`, which extends shared-web's, preloads `unit-setup.mjs` into every test process, and picks the untested `src/` files with a function rather than a `**` glob, which would skip a checkout under a dot directory (a bb worktree in `~/.bb/`).
`unit-setup.mjs` registers happy-dom's globals and turns `.css`, `.shtml` and `dockview-core/css` imports into text modules, as the build does, so a fresh unit test can import any module in `src/`.

## CI and reviews

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) is one caller of slicc-shared-web's [pipeline](https://github.com/ai-ecoverse/slicc-shared-web#pipeline), on pull requests, in the merge queue and on pushes to main, which cancel nothing.

- **Lint** runs on every event through `.github/scripts/gate.mjs lint`, which fails unless `npm run lint` ends with `slicc-lint: PASS`.
- **Tests** run on pull requests and in the merge queue, on Chrome with a window under Xvfb, split across four shards by timings, each with `TEST_CONCURRENCY=4` and `--max-old-space-size=8192`. `ci / integration` passes only when the shards' JUnit reports hold a test that ran and no failure.
- **Reviews:** every push to a pull request gets a Claude and a Codex review on Bedrock, with this repo's code and design guidance in `review-prompt`. Each side of the change (`head`, `base`) has two review browsers: `npm run review:browser` (`.github/scripts/review-browser.mjs`) builds that side if `dist/` is missing, serves its test page once (`head` on port 8301, `base` on 8302) and opens `/ui/?delay=0` in a 1440×900 window, light in the `extension` browser and dark in the `cli` one. The reviewers shoot base and head side by side, light and dark, desktop and a 420×860 phone viewport, and the pipeline's `post` job, the only one with `CLOUDFLARE_API_TOKEN`, puts their screenshots in R2 (`slicc-pr-screenshots`). `ci / review` passes when both approve.
- **Release:** semantic-release publishes on a push to main only, with npm trusted publishing registered for `ci.yml` (`npm run trust`).

## License

Apache-2.0
