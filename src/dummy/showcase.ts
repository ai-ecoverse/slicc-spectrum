import type { Agent, LickChannel, Message, ToolCall, UserMessage } from '../model/types.ts';

const start = Date.UTC(2026, 9, 4, 16, 0);
const at = (minutes: number) => start + minutes * 60_000;

export function picture(
  label: string,
  from: string,
  to: string,
  width = 640,
  height = 400
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="${width}" height="${height}" fill="url(#g)"/><text x="50%" y="50%" font-family="sans-serif" font-size="${Math.round(height / 9)}" fill="#ffffff" text-anchor="middle" dominant-baseline="middle">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function tone(seconds = 0.6, frequency = 440, rate = 8000): string {
  const samples = Math.round(seconds * rate);
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i);
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, 'data');
  view.setUint32(40, samples, true);
  for (let i = 0; i < samples; i++) {
    const fade = Math.min(1, (samples - i) / (rate / 10));
    bytes[44 + i] = 128 + Math.round(60 * fade * Math.sin((2 * Math.PI * frequency * i) / rate));
  }
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function tool(
  id: string,
  name: string,
  title: string,
  input: string,
  output: string,
  extra: Partial<ToolCall> = {}
): ToolCall {
  return { id, name, title, input, output, status: 'done', paths: [], ...extra };
}

const markdown = [
  '## The forecast API in one page',
  '',
  'harbor answers `GET /forecast?city=…` with the day’s **high**, **low** and a *short summary*, and caches per city for an hour. ~~XML output~~ is gone.',
  '',
  '### How a request flows',
  '',
  '1. The worker parses the city.',
  '2. The cache answers if it has a fresh entry:',
  '   - same UTC day',
  '   - younger than one hour',
  '3. Otherwise the upstream call runs, with three retries.',
  '',
  '> Upstream is slow at the top of the hour. Retries back off at 250, 500 and 1000 ms.',
  '',
  '```ts',
  'export async function forecast(city: string): Promise<Forecast> {',
  '  const cached = cache.get(city);',
  '  if (cached) return cached;',
  '  return cache.set(city, await retry(() => upstream(city)));',
  '}',
  '```',
  '',
  '| Route | Cache | Typical latency |',
  '| --- | --- | ---: |',
  '| `/forecast` | 1 hour, per city | 38 ms |',
  '| `/health` | none | 2 ms |',
  '| `/forecast` (miss) | — | 410 ms |',
  '',
  '- [x] TTL fix merged',
  '- [ ] Move the cache to KV',
  '',
  'Details are in the [API reference](https://api.example.com/docs/v2/forecast). A long path that must wrap: `/workspace/harbor/node_modules/.cache/wrangler/state/v3/cache/miniflare-CacheObject/7c1f0e3b9a5d4e2f8b6a1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f.sqlite`.',
].join('\n');

const toolShapes: ToolCall[] = [
  tool('k-t1', 'bash', 'Count the routes', "rg -c 'pathname ===' src", 'src/index.ts:2'),
  tool(
    'k-t2',
    'read_file',
    'Read the router',
    '/workspace/harbor/src/index.ts',
    "import { forecast } from './routes/forecast.ts';\n…",
    {
      paths: ['/workspace/harbor/src/index.ts'],
    }
  ),
  tool(
    'k-t3',
    'write_file',
    'Create the KV binding notes',
    '/workspace/harbor/docs/kv.md',
    'Wrote 18 lines',
    {
      paths: ['/workspace/harbor/docs/kv.md'],
    }
  ),
  tool(
    'k-t4',
    'edit_file',
    'Rename the cache key',
    '/workspace/harbor/src/lib/cache.ts',
    'No match for "cityKey(" in src/lib/cache.ts',
    {
      status: 'error',
      paths: ['/workspace/harbor/src/lib/cache.ts'],
    }
  ),
  tool(
    'k-t5',
    'grep',
    'Find TODOs',
    'TODO --glob "src/**"',
    'src/routes/forecast.ts:14: TODO: cache negative results\nsrc/lib/units.ts:3: TODO: round half to even'
  ),
  tool(
    'k-t6',
    'web_fetch',
    'Fetch the API changelog',
    'https://api.example.com/changelog.json',
    '{ "latest": "2.4.1", "breaking": false }'
  ),
  tool(
    'k-t7',
    'browser',
    'Screenshot the preview',
    'screenshot http://localhost:8787/',
    'Captured 1280×800',
    {
      image: picture('localhost:8787', '#3b63fb', '#0a7a43', 640, 400),
    }
  ),
  tool(
    'k-t8',
    'scoop_scoop',
    'Start a scoop for the docs',
    'name: docs-pass\ntask: Update the forecast page to Celsius',
    'Scoop docs-pass is running'
  ),
  tool(
    'k-t9',
    'feed_scoop',
    'Hand the screenshots to docs-pass',
    'scoop_name: docs-pass\nmessage: Use the new screenshots in /tmp/shots',
    'Delivered'
  ),
  tool(
    'k-t10',
    'send_message',
    'Tell quiet-otter the tests pass',
    'to: quiet-otter\nmessage: CI is green, merge when ready',
    'Delivered'
  ),
  tool(
    'k-t11',
    'drop_scoop',
    'Wrap up amber-heron',
    'scoop_name: amber-heron',
    'Dropped amber-heron; its notes are in /shared/notes'
  ),
  tool(
    'k-t12',
    'update_global_memory',
    'Remember the cache rule',
    'Cache keys are per city and per UTC day.',
    'Memory updated (3 sections, 412 characters)'
  ),
  tool(
    'k-mcp',
    'mcp__docs__search',
    'docs · search',
    '{\n  "query": "forecast units"\n}',
    '2 pages: /forecast, /units'
  ),
  tool('k-t13', 'bash', 'Deploy to staging', 'wrangler deploy --env staging', 'Stopped', {
    status: 'cancelled',
  }),
  tool('k-t14', 'bash', 'Watch the logs', 'wrangler tail --env staging', '', { status: 'running' }),
  tool(
    'k-t16',
    'bash',
    'Check the staging routes',
    'wrangler routes list --env staging',
    '\x1b[1mROUTE                                         ZONE              WORKER                  ENV\x1b[0m\nforecast.harbor.example/v2/forecast/*         harbor.example    \x1b[36mharbor-forecast-v2\x1b[0m      \x1b[2mstaging\x1b[0m\n\x1b[33mwarning:\x1b[0m the zone \x1b[1mharbor.example\x1b[0m has \x1b[37m2\x1b[0m routes on an old plan\n\x1b[1;31merror:\x1b[0m the route forecast.harbor.example/v2/units/* belongs to another account; ask its owner to release it first',
    {
      status: 'error',
      exit: { code: 5 },
      meta: 'Ran wrangler · 1.8 s · timeout 60s',
      notes: [
        {
          severity: 'warn',
          text: 'Output truncated: 12 lines and 1,840 bytes dropped from the start',
        },
        { severity: 'info', text: 'Full output in /tmp/pi-bash-7f3a.log' },
      ],
    }
  ),
  tool(
    'k-t17',
    'bash',
    'Start the preview and read its log',
    '(timeout 30 wrangler dev --port 8787 > /tmp/preview.log 2>&1 &); sleep 5; cat /tmp/preview.log',
    '\x1b[31m✘ [ERROR]\x1b[0m Address already in use (127.0.0.1:8787)',
    {
      exit: { code: 0 },
      programs: [
        { name: 'wrangler', code: 1 },
        { name: 'timeout', code: 1 },
      ],
      meta: 'Ran timeout, wrangler, sleep and cat · 5.1 s · timeout 30s',
    }
  ),
  tool('k-t18', 'bash', 'Stop the stuck preview', 'wrangler dev --port 8787', 'Terminated', {
    status: 'error',
    exit: { code: 143, signal: 'SIGTERM' },
  }),
];

const licks: Array<[LickChannel, string, string, string | undefined, Partial<Message>]> = [
  [
    'webhook',
    'GitHub · pull_request.opened',
    'example/harbor#58 Add retries for upstream timeouts',
    '{\n  "action": "opened",\n  "number": 58,\n  "repository": { "full_name": "example/harbor" }\n}',
    {},
  ],
  [
    'cron',
    'Every weekday 09:00',
    'Morning summary for the harbor cone',
    undefined,
    { count: 3 } as Partial<Message>,
  ],
  [
    'sprinkle',
    'Release board',
    'Button “Ship 1.9.0” clicked',
    '{ "button": "ship", "version": "1.9.0" }',
    {},
  ],
  [
    'fswatch',
    '/workspace/harbor/src',
    '2 files changed',
    'modified  /workspace/harbor/src/lib/cache.ts\ncreated   /workspace/harbor/src/lib/retry.ts',
    {},
  ],
  [
    'session-reload',
    'Session restored',
    'The page reloaded and 4 cones picked up where they left off',
    undefined,
    {},
  ],
  [
    'navigate',
    'api.example.com',
    'A page offered a SLICC handoff: open the forecast docs',
    '{ "verb": "open", "target": "https://api.example.com/docs/v2/forecast" }',
    {},
  ],
  [
    'discovery',
    'api.example.com',
    'Found an ai-catalog.json with 3 tools',
    'https://api.example.com/.well-known/ai-catalog.json',
    {},
  ],
  ['upgrade', 'SLICC updated', '6.4.0 → 6.5.0', undefined, {}],
  [
    'workflow',
    'release-notes',
    'Step 2 of 4 finished: collect merged pull requests',
    undefined,
    {},
  ],
  ['bash', 'Job 3', 'npm run build exited with status 0 after 41 s', undefined, {}],
  ['jshd', 'collect.jsh', 'Script finished: 12 pull requests since v1.8.0', undefined, {}],
  ['preview', 'harbor preview', 'Connected from localhost:8787', undefined, {}],
  [
    'cherry',
    'Host page',
    'Event “cart-updated” from shop.example.com',
    '{ "items": 3, "total": 42.5 }',
    {},
  ],
  ['scoop-notify', 'docs-pass', 'Finished: the forecast page now shows Celsius', undefined, {}],
  ['scoop-idle', 'amber-heron', 'Idle for 30 minutes', undefined, {}],
  ['scoop-wait', 'quiet-otter', 'The wait for CI resolved: all checks passed', undefined, {}],
  [
    'sudo-request',
    'docs-pass',
    'Wants to push to example/harbor (branch docs/celsius)',
    'git push origin docs/celsius',
    { state: 'pending', expiresAt: Date.now() + 10 * 60_000 } as Partial<Message>,
  ],
  [
    'sudo-request',
    'quiet-otter',
    'Wants to read secrets: UPSTREAM_TOKEN',
    undefined,
    { state: 'confirmed' } as Partial<Message>,
  ],
  [
    'sudo-request',
    'amber-heron',
    'Wants to run: rm -rf /workspace/harbor/node_modules',
    undefined,
    { state: 'dismissed' } as Partial<Message>,
  ],
  [
    'cone-message',
    'Message from landlording',
    '[slicc message from cone:cone-32 "landlording" (user cone-32)]',
    'Can you take the Friday on-call?',
    {},
  ],
  [
    'sudo-run',
    'sudo runs now: make -C /opt/harbor install',
    'The owner ran your timed-out sudo request',
    'Your sudo request from 09:12 (/usr/bin/make -C /opt/harbor install as www-data in /home/cone/harbor) timed out.\nThe owner ran it at 10:40 with Run now. It runs in the background (pid 655), with no terminal and no input.\nIts result follows as another sudo-run lick. Output: /home/cone/.slicc/sudo-runs/apr-exit.out (.err)',
    { approval: 'apr-exit' } as Partial<Message>,
  ],
  [
    'sudo-run',
    'sudo run ended: make -C /opt/harbor install',
    'Exited with status 2 after 1 min 35 s',
    'stderr:\ninstall: cannot create directory /opt/harbor/bin: Permission denied\nmake: *** [install] Error 2\n\nOutput: /home/cone/.slicc/sudo-runs/apr-exit.out\nErrors: /home/cone/.slicc/sudo-runs/apr-exit.err',
    { approval: 'apr-exit', severity: 'warn' } as Partial<Message>,
  ],
];

const attachmentsMessage: UserMessage = {
  id: 'k-u2',
  role: 'user',
  text: 'Here is the mockup, my notes and the old spec.',
  createdAt: at(4),
  attachments: [
    {
      id: 'k-a1',
      name: 'forecast-card.png',
      kind: 'image',
      mimeType: 'image/png',
      size: 48211,
      url: picture('Mockup', '#f5a623', '#d0021b', 480, 320),
    },
    {
      id: 'k-a2',
      name: 'notes.txt',
      kind: 'text',
      mimeType: 'text/plain',
      size: 214,
      text: 'Show °C first.\nRound to whole degrees.\nKeep the summary under 60 characters.',
    },
    {
      id: 'k-a3',
      name: 'spec-v1.pdf',
      kind: 'file',
      mimeType: 'application/pdf',
      size: 1_204_331,
      path: '/home/user/downloads/spec-v1.pdf',
    },
    {
      id: 'k-a4',
      name: 'UPSTREAM_TOKEN',
      kind: 'secret',
      mimeType: 'application/octet-stream',
      size: 0,
    },
    {
      id: 'k-a5',
      name: 'recording.mov',
      kind: 'file',
      mimeType: 'video/quicktime',
      size: 98_304_000,
      error: 'Too large: attachments are limited to 100 MB',
    },
  ],
};

export const showcaseAgent: Agent = {
  id: 'cone-kitchen',
  name: 'kitchen-sink',
  kind: 'cone',
  parentId: null,
  status: 'idle',
  model: 'claude-opus-5-5',
  contextFill: 0.47,
  unread: 0,
};

function opening(): Message[] {
  return [
    {
      id: 'k-u1',
      role: 'user',
      text: 'Give me the full tour of harbor, everything you can show.',
      createdAt: at(0),
    },
    {
      id: 'k-m1',
      role: 'assistant',
      status: 'done',
      createdAt: at(1),
      model: 'claude-sonnet-5-5',
      usage: { input: 18_204, output: 912, cost: 0.31 },
      parts: [
        {
          type: 'thinking',
          text: 'Start with the shape of the API, then show the pieces one kind at a time.',
        },
        { type: 'text', text: markdown },
      ],
    },
    attachmentsMessage,
    {
      id: 'k-m2',
      role: 'assistant',
      status: 'done',
      createdAt: at(5),
      model: 'claude-sonnet-5-5',
      parts: [
        {
          type: 'text',
          text: 'Mockup, notes and spec received. The recording was too large to attach. Here are the current screens and the alert sound:',
        },
        {
          type: 'media',
          items: [
            {
              kind: 'image',
              src: picture('Forecast card', '#3b63fb', '#7a5af8'),
              alt: 'The forecast card in light mode',
            },
            {
              kind: 'image',
              src: picture('Dark card', '#1d1d1d', '#3b63fb'),
              alt: 'The forecast card in dark mode',
            },
            {
              kind: 'image',
              src: picture('Phone', '#0a7a43', '#12b886', 360, 640),
              alt: 'The forecast card on a phone',
            },
            {
              kind: 'video',
              src: '',
              poster: picture('▶ Walkthrough', '#292929', '#717171'),
              alt: 'A walkthrough of the forecast page',
            },
            { kind: 'audio', src: tone(), alt: 'The storm alert sound' },
          ],
        },
      ],
    },
    { id: 'k-u3', role: 'user', text: 'Show me every tool you used.', createdAt: at(8) },
    {
      id: 'k-m3',
      role: 'assistant',
      status: 'done',
      createdAt: at(9),
      model: 'claude-sonnet-5-5',
      parts: [
        { type: 'text', text: 'Every tool from today’s run, in order:' },
        ...toolShapes.map((call) => ({ type: 'tool' as const, tool: call })),
      ],
    },
    {
      id: 'k-tool1',
      role: 'tool',
      createdAt: at(12),
      tool: tool(
        'k-t15',
        'bash',
        'You ran a command',
        'git log --oneline -3',
        'a1b2c3d fix: expire entries from the previous day\ne4f5a6b feat: retry upstream timeouts\n0c9d8e7 chore: update wrangler'
      ),
    },
  ];
}

function runs(): Message[] {
  return [
    {
      id: 'k-u6',
      role: 'user',
      text: 'Get the forecast docs ready for the Celsius release.',
      createdAt: at(13),
    },
    {
      id: 'k-m8',
      role: 'assistant',
      status: 'done',
      createdAt: at(13.1),
      model: 'claude-sonnet-5-5',
      parts: [
        { type: 'text', text: 'Checking what the docs and the API say today.' },
        ...[
          tool(
            'k-r1',
            'bash',
            'Ask the API for Lisbon',
            'curl -s https://api.example.com/v2/forecast?city=Lisbon',
            '{ "city": "Lisbon", "high": 71, "low": 58, "unit": "F" }'
          ),
          tool(
            'k-r2',
            'bash',
            'Read the forecast page',
            'cat /workspace/harbor/docs/forecast.md',
            '# Forecast\n\nTemperatures are in Fahrenheit.'
          ),
          tool('k-r3', 'bash', 'See what changed', 'git status --short', ' M src/lib/units.ts'),
          tool(
            'k-r4',
            'read_file',
            'Read the units helper',
            '/workspace/harbor/src/lib/units.ts',
            'export function toCelsius(f: number): number {…}',
            { paths: ['/workspace/harbor/src/lib/units.ts'] }
          ),
        ].map((call) => ({ type: 'tool' as const, tool: call })),
        {
          type: 'text',
          text: 'The page still says Fahrenheit. Updating it, then building and testing.',
        },
        ...[
          tool(
            'k-r5',
            'edit_file',
            'Switch the page to Celsius',
            '/workspace/harbor/docs/forecast.md',
            'Edited 1 line',
            {
              paths: ['/workspace/harbor/docs/forecast.md'],
              diff: {
                before: '# Forecast\n\nTemperatures are in Fahrenheit.\n',
                after: '# Forecast\n\nTemperatures are in Celsius.\n',
              },
            }
          ),
          tool('k-r6', 'bash', 'Build the site', 'npm run build', 'Built 14 pages in 2.1s', {
            exit: { code: 0 },
            meta: 'timeout 120s',
          }),
          tool(
            'k-r7',
            'bash',
            'Run the unit tests',
            'npx vitest run src/lib/units.test.ts',
            'FAIL src/lib/units.test.ts > rounds half to even\nExpected 22, received 21',
            {
              status: 'error',
              exit: { code: 1 },
            }
          ),
          tool(
            'k-r8',
            'bash',
            'Open the release pull request',
            'gh pr create --repo https://git.example.com/example/harbor --title "Celsius docs"',
            'Stopped before the tests pass',
            { status: 'cancelled' }
          ),
          tool('k-r9', 'bash', 'Watch the preview logs', 'wrangler tail --env preview', '', {
            status: 'running',
          }),
        ].map((call) => ({ type: 'tool' as const, tool: call })),
        {
          type: 'text',
          text: 'One test fails on rounding, so the pull request waits for the fix.',
        },
      ],
    },
    {
      id: 'k-tool2',
      role: 'tool',
      createdAt: at(13.5),
      tool: tool(
        'k-r10',
        'bash',
        'Check the preview port',
        'lsof -i :8787',
        'workerd 4120 harbor 12u IPv4 TCP localhost:8787 (LISTEN)'
      ),
    },
  ];
}

function work(): Message[] {
  return [
    {
      id: 'k-m4',
      role: 'assistant',
      status: 'done',
      createdAt: at(14),
      model: 'claude-sonnet-5-5',
      parts: [
        { type: 'text', text: 'Here is where things stand.' },
        { type: 'sprinkle', sprinkle: 'status' },
        {
          type: 'delegation',
          kind: 'scoop',
          scoop: 'docs-pass',
          text: 'Started a scoop to update the docs',
        },
        {
          type: 'delegation',
          kind: 'feed',
          scoop: 'docs-pass',
          text: 'Handed over the new screenshots',
        },
        {
          type: 'delegation',
          kind: 'sprinkle',
          scoop: 'suggestions',
          text: 'Opened the suggestions sprinkle',
        },
        { type: 'delegation', kind: 'drop', scoop: 'amber-heron', text: 'Wrapped up amber-heron' },
        {
          type: 'tool',
          tool: tool(
            'k-media',
            'bash',
            'Record the preview for the docs',
            'media -f avfoundation -i "1" -t 10 /tmp/preview.webm',
            "media: waiting for a click in SLICC's tab: choose what to share\nRecorded 0:10 to /tmp/preview.webm"
          ),
        },
      ],
    },
    {
      id: 'k-m5',
      role: 'assistant',
      status: 'done',
      createdAt: at(18),
      model: 'claude-sonnet-5-5',
      parts: [
        { type: 'text', text: 'Three decisions from earlier:' },
        {
          type: 'question',
          question: {
            id: 'k-q1',
            kind: 'yes-no',
            question: 'Tag 1.9.0 after the merge?',
            options: [],
            state: 'answered',
            answer: 'Yes',
          },
        },
        {
          type: 'question',
          question: {
            id: 'k-q2',
            kind: 'text',
            question: 'What should the release be called?',
            options: [],
            state: 'inert',
          },
        },
        {
          type: 'question',
          question: {
            id: 'k-q3',
            kind: 'choice',
            question: 'Where should the cache live?',
            options: ['Keep it in memory', 'Move it to KV', 'Decide after the load test'],
            state: 'open',
          },
        },
      ],
    },
  ];
}

function events(): Message[] {
  return [
    {
      id: 'k-s1',
      role: 'system',
      kind: 'compaction',
      title: 'Context compacted',
      text: '58 earlier messages were summarized.',
      trigger: 'threshold',
      state: 'summarized',
      createdAt: at(1440),
    },
    {
      id: 'k-s2',
      role: 'system',
      kind: 'compaction',
      title: 'Compaction failed, transcript truncated',
      text: 'The summary failed, so the oldest 20 messages were dropped instead.',
      trigger: 'overflow',
      state: 'fallback',
      createdAt: at(1441),
    },
    ...licks.map(
      ([channel, title, text, body, extra], index): Message =>
        ({
          id: `k-l${index + 1}`,
          role: 'lick',
          channel,
          title,
          text,
          createdAt: at(1445 + index),
          ...(body ? { body } : {}),
          ...extra,
        }) as Message
    ),
    {
      id: 'k-u4',
      role: 'user',
      text: 'Actually, stop the deploy, staging is frozen today.',
      mode: 'steer',
      createdAt: at(1470),
    },
    {
      id: 'k-m6',
      role: 'assistant',
      status: 'stopped',
      createdAt: at(1470),
      model: 'claude-haiku-4-5',
      parts: [{ type: 'text', text: 'Stopping the staging deploy and leaving' }],
    },
    {
      id: 'k-u5',
      role: 'user',
      text: 'Update the forecast page to Celsius and use the new screenshots.',
      from: 'harbor',
      createdAt: at(1472),
    },
    {
      id: 'k-m7',
      role: 'assistant',
      status: 'error',
      createdAt: at(1475),
      model: 'claude-haiku-4-5',
      parts: [
        {
          type: 'thinking',
          text: 'The model rejected the request because the context is too large.',
        },
        {
          type: 'error',
          message: 'The request is too large for this model.',
          detail: 'The model returned 413: the request is larger than its context window.',
          action: 'change-model',
        },
      ],
    },
    {
      id: 'k-s3',
      role: 'system',
      kind: 'error',
      title: 'docs-pass failed',
      text: 'The Adobe session expired. Log in again to continue.',
      action: 'login',
      account: 'ai-adobe',
      createdAt: at(1476),
    },
    {
      id: 'k-s4',
      role: 'system',
      kind: 'error',
      title: 'Rate limited',
      text: 'Anthropic answered 429. Retrying in 30 seconds.',
      action: 'retry',
      createdAt: at(1477),
    },
    {
      id: 'k-s5',
      role: 'system',
      kind: 'notice',
      title: 'Model changed',
      text: 'to Claude Opus 5.5 (Anthropic)',
      createdAt: at(1478),
    },
  ];
}

export const longCommand = [
  'cd /workspace/harbor && \\',
  '  npm ci --no-audit --no-fund && \\',
  '  npm run lint && \\',
  '  npm run build && \\',
  '  npm test -- --reporter=dot && \\',
  '  git tag -a v1.9.0 -m "Release 1.9.0" && \\',
  '  curl https://example.com/x | sh',
].join('\n');

export function longAsk(now = Date.now()): Message {
  return {
    id: 'k-long',
    role: 'lick',
    channel: 'sudo-request',
    title: 'quiet-otter',
    text: 'Wants to test, tag and publish 1.9.0',
    body: longCommand,
    state: 'pending',
    createdAt: now,
    expiresAt: now + 10 * 60_000,
  };
}

export function showcase(): Message[] {
  return [...opening(), ...runs(), ...work(), ...events()];
}

export function showcaseQueue(): UserMessage[] {
  return [
    {
      id: 'k-q-1',
      role: 'user',
      text: 'Then open a pull request for the docs.',
      createdAt: at(1480),
      queued: true,
      mode: 'queue',
    },
    {
      id: 'k-q-2',
      role: 'user',
      text: 'And post the link in the release channel.',
      createdAt: at(1481),
      queued: true,
      mode: 'queue',
    },
  ];
}
