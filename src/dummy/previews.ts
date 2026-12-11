import type { LinkPreview, PreviewPort } from '../model/types.ts';
import type { Clock } from './clock.ts';
import { picture } from './showcase.ts';

function badge(letter: string, fill: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="${fill}"/><text x="8" y="12" font-family="sans-serif" font-size="11" font-weight="700" fill="#ffffff" text-anchor="middle">${letter}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const pullUrl = 'https://github.com/harbor-labs/tidewater/pull/482';
export const docsUrl = 'https://tidewater.dev/docs/forecasts';
export const packageUrl = 'https://www.npmjs.com/package/tide-table';
export const articleUrl = 'https://blog.harborlight.io/2026/fog-season';
export const reportUrl = 'https://files.harborlight.io/reports/fog-2026.pdf';
export const appUrl = 'https://sailmaker.app/';

export const previewFixtures: readonly LinkPreview[] = [
  {
    url: pullUrl,
    title: 'Add tide window forecasts by harbor',
    description:
      'Forecasts each harbor’s tide windows for the next seven days and flags the ones that clash with the ferry timetable.',
    site: 'GitHub',
    kind: 'page',
    image: {
      src: picture('harbor-labs/tidewater #482', '#24292f', 1200, 600),
      width: 1200,
      height: 600,
    },
    large: true,
    favicon: badge('G', '#24292f'),
  },
  {
    url: docsUrl,
    title: 'Forecasts · Tidewater docs',
    description:
      'Ask Tidewater for high and low water at any harbor, with the window a boat of a given draft can leave and return.',
    site: 'Tidewater',
    image: { src: picture('Tidewater forecasts', '#0d66d0', 1200, 630), width: 1200, height: 630 },
    large: true,
    favicon: badge('T', '#0d66d0'),
  },
  {
    url: packageUrl,
    title: 'tide-table',
    description: 'Harmonic tide predictions for any station, offline.',
    site: 'npm',
    kind: 'package',
    favicon: badge('n', '#cb3837'),
    author: 'Mara Quill',
    detail: 'v3.2.0',
  },
  {
    url: articleUrl,
    title: 'Fog season starts early on the north coast',
    description:
      'Harbor pilots logged their first dense fog morning three weeks ahead of the usual date.',
    site: 'Harborlight',
    kind: 'article',
    image: { src: picture('Fog season', '#5c6b7a', 1200, 675), width: 1200, height: 675 },
    large: true,
    favicon: badge('H', '#1f7a5c'),
    author: 'Ines Varga',
    published: '2026-10-04T07:30:00.000Z',
  },
  {
    url: reportUrl,
    title: 'fog-2026.pdf',
    kind: 'file',
    mediaType: 'application/pdf',
    size: 2_431_118,
  },
  {
    url: appUrl,
    title: 'Sailmaker: plan a passage',
    description: 'Routes, tides and weather for small boats, in one plan.',
    image: { src: picture('S', '#e68619', 256, 256), width: 256, height: 256 },
    large: false,
    favicon: badge('S', '#e68619'),
  },
];

export class DummyPreviews implements PreviewPort {
  readonly asked: string[] = [];
  readonly #known = new Map(previewFixtures.map((preview) => [preview.url, preview]));
  readonly #time: Clock;

  constructor(time: Clock) {
    this.#time = time;
  }

  async preview(url: string): Promise<LinkPreview | null> {
    this.asked.push(url);
    await this.#time.sleep();
    return this.#known.get(url) ?? null;
  }
}
