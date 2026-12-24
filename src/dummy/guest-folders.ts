import type { GuestFolderLeft, GuestFolderNewer, GuestFolderPreview } from '../model/types.ts';

export const guestFoldersLocked =
  'Unlock the vault first. Without it, SLICC can’t check these files for your secrets.';
export const guestFolderReplaced = 'Another folder was picked since.';
export const guestFolderOld = 'This folder was checked too long ago. Look at it again.';
export const guestFolderTaken = 'The guest already has this folder, or one inside or around it.';
export const guestFolderBusy = 'The copy is being updated. Try again once that’s done.';
export const guestFolderLarge = 'This folder has more than 20,000 files. Pick a smaller one.';
export const guestFolderNote =
  'These files changed while the folder was copied, so they stayed out: src/lib/cache.ts, src/lib/units.ts.';

export interface FolderFixture {
  leads?: string;
  files: number;
  bytes: number;
  ignored?: number;
  left?: ReadonlyArray<Omit<GuestFolderLeft, 'handle'> & { choice?: true }>;
  more?: number;
  refused?: string;
}

const secrets: FolderFixture['left'] = [
  { path: '.env.local', why: 'secret', found: 'vault', choice: true },
  { path: 'deploy/pier.pem', why: 'secret', found: 'name', choice: true },
  { path: 'scripts/upload.sh', why: 'secret', found: 'key', choice: true },
  { path: '.ssh', why: 'secret' },
];

export const folderFixtures: Record<string, FolderFixture> = {
  '/workspace/harbor': {
    files: 212,
    bytes: 3_460_300,
    ignored: 38,
    left: [
      ...secrets,
      { path: 'data/latest', why: 'link' },
      { path: 'video/pier-timelapse.mp4', why: 'large' },
      { path: 'run/harbor.sock', why: 'special' },
      { path: 'vendor/tides', why: 'repository' },
      { path: 'docs/private.md', why: 'unreadable' },
    ],
  },
  '/workspace/harbor/docs': { files: 12, bytes: 40_960 },
  '/workspace/harbor-site': {
    files: 48,
    bytes: 912_000,
    left: [
      { path: '.cache', why: 'hidden' },
      { path: '.editorconfig', why: 'hidden' },
    ],
    more: 14,
  },
  '/workspace/ferry-notes': { leads: '/workspace/archive/ferry-notes', files: 9, bytes: 18_400 },
  '/workspace/moorings': {
    files: 0,
    bytes: 0,
    left: [{ path: 'moorings.key', why: 'secret', found: 'name', choice: true }],
  },
  '/workspace/empty-dock': { files: 0, bytes: 0, ignored: 1 },
  '/workspace/tide-data': { files: 0, bytes: 0, refused: guestFolderLarge },
  '/mnt/pier': { files: 31, bytes: 204_800, ignored: 2 },
};

export const offeredFolders: Record<string, readonly string[]> = {
  'cone-sliccy': Object.keys(folderFixtures),
  'cone-harbor': ['/workspace/harbor', '/workspace/harbor-site'],
};

export const newerFixtures: GuestFolderNewer[] = [
  { path: 'docs/plan.md', status: 'modified' },
  { path: 'src/routes/tides.ts', status: 'added' },
  { path: 'src/legacy/xml.ts', status: 'deleted' },
];

export function previewFixture(
  picked: string,
  number: number,
  newer?: readonly GuestFolderNewer[]
): GuestFolderPreview {
  const fixture = folderFixtures[picked] ?? { files: 3, bytes: 4_096 };
  const { leads, ignored = 0, left = [], more, refused } = fixture;
  if (refused) return { path: picked, files: 0, bytes: 0, ignored: 0, left: [], refused };
  const listed = left.map(({ choice, ...entry }, index) => ({
    ...entry,
    ...(choice ? { handle: `secret-${number}-${index}` } : {}),
  }));
  const brought = newer?.filter(({ status }) => status !== 'deleted').length;
  const files = brought ?? fixture.files;
  const some = newer ? newer.length > 0 : files > 0 || listed.some((entry) => 'handle' in entry);
  return {
    path: leads ?? picked,
    files,
    bytes: brought === undefined ? fixture.bytes : brought * 1_536,
    ignored,
    left: listed,
    ...(more ? { more } : {}),
    ...(newer?.length ? { newer: [...newer] } : {}),
    ...(some ? { handle: `preview-${number}` } : {}),
  };
}
