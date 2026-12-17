import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, relative, resolve, sep } from 'node:path';
import { Extractor, ExtractorConfig } from '@microsoft/api-extractor';

const root = import.meta.dirname;
const built = resolve(root, 'build/types');
const out = resolve(root, 'dist/types');
const SHARED = 'shared.d.ts';
const BARREL = resolve(built, '__public.d.ts');
const manifest = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const ENTRIES = Object.values(manifest.exports)
  .filter((entry) => typeof entry === 'object' && entry.types)
  .map(({ types }) => types.replace(/^\.\/dist\/types\//, ''));
const BARE = /^(?:import|export)\b[^;]*?['"]([^'".][^'"]*)['"];?\n/gm;
const GLOBALS = `
declare global {
    interface SymbolConstructor {
        readonly metadata: unique symbol;
    }
}
`;
const COMPILER = {
  target: 'es2024',
  module: 'nodenext',
  moduleResolution: 'nodenext',
  lib: ['es2024', 'dom', 'dom.iterable', 'webworker.importscripts'],
  types: [],
  strict: true,
  skipLibCheck: true,
};
const ts = createRequire(
  createRequire(import.meta.url).resolve('@microsoft/api-extractor/package.json')
)('typescript');
const modules = `${sep}node_modules${sep}`;

const specifier = (from, entry) => {
  const path = relative(dirname(from), resolve(built, entry)).replace(/\.d\.ts$/, '.js');
  return path.startsWith('.') ? path : `./${path}`;
};
const safe = (entry) => entry.replace(/\.d\.ts$/, '').replace(/\W+/g, '_');
const owner = (file) => {
  const tail = file.slice(file.lastIndexOf(modules) + modules.length).split(sep);
  return tail[0].startsWith('@') ? `${tail[0]}/${tail[1]}` : tail[0];
};

function inspect() {
  const files = ENTRIES.map((entry) => resolve(built, entry));
  const program = ts.createProgram(files, {
    ...ts.convertCompilerOptionsFromJson(COMPILER, root).options,
    noEmit: true,
  });
  const checker = program.getTypeChecker();
  const real = (symbol) =>
    symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  const packages = new Set();
  for (const source of program.getSourceFiles()) {
    const file = resolve(source.fileName);
    if (file.includes(modules) && !program.isSourceFileDefaultLibrary(source))
      packages.add(owner(file));
  }
  const entries = ENTRIES.map((entry, i) => {
    const module = checker.getSymbolAtLocation(program.getSourceFile(files[i]));
    const names = new Map();
    for (const symbol of checker.getExportsOfModule(module))
      names.set(symbol.escapedName, real(symbol));
    return { entry, names };
  });
  return { entries, packages: [...packages].sort() };
}

function plan(entries) {
  const owners = new Map();
  for (const { entry, names } of entries)
    for (const [name, symbol] of names) {
      const found = owners.get(name) ?? [];
      found.push({ entry, symbol });
      owners.set(name, found);
    }
  const barrel = [];
  const local = new Map(entries.map(({ entry }) => [entry, []]));
  for (const [name, found] of owners) {
    const distinct = [...new Set(found.map(({ symbol }) => symbol))];
    if (distinct.length === 1) {
      barrel.push({ from: found[0].entry, name, as: name });
      for (const { entry } of found) local.get(entry).push({ name, as: name });
      continue;
    }
    for (const { entry, symbol } of found) {
      const as = `${name}__${safe(entry)}_${distinct.indexOf(symbol)}`;
      if (!barrel.some((one) => one.as === as)) barrel.push({ from: entry, name, as });
      local.get(entry).push({ name: as, as: name });
    }
  }
  return { barrel, local };
}

function rollup(bundled) {
  const config = ExtractorConfig.prepare({
    configObject: {
      projectFolder: root,
      mainEntryPointFilePath: BARREL,
      bundledPackages: bundled,
      compiler: { overrideTsconfig: { compilerOptions: COMPILER, files: [BARREL] } },
      apiReport: { enabled: false },
      docModel: { enabled: false },
      tsdocMetadata: { enabled: false },
      dtsRollup: { enabled: true, untrimmedFilePath: resolve(out, SHARED) },
      messages: {
        extractorMessageReporting: { default: { logLevel: 'none' } },
        tsdocMessageReporting: { default: { logLevel: 'none' } },
        compilerMessageReporting: { default: { logLevel: 'error' } },
      },
    },
    configObjectFullPath: resolve(root, 'api-extractor.json'),
    packageJsonFullPath: resolve(root, 'package.json'),
  });
  const errors = [];
  const result = Extractor.invoke(config, {
    localBuild: true,
    messageCallback: (message) => {
      if (message.logLevel === 'error') errors.push(message.text);
      message.handled = true;
    },
  });
  if (!result.succeeded) throw new Error(errors.join('\n') || 'api-extractor failed');
}

async function finish(file) {
  const text = await readFile(file, 'utf8');
  const left = [...text.matchAll(BARE)].map(([, from]) => from);
  if (left.length) throw new Error(`${SHARED} still imports ${[...new Set(left)].join(', ')}`);
  await writeFile(file, `${text}${GLOBALS}`);
}

const listed = (items) => items.map(({ name, as }) => (name === as ? name : `${name} as ${as}`));

const { entries, packages } = inspect();
const { barrel, local } = plan(entries);
await writeFile(
  BARREL,
  [...Map.groupBy(barrel, ({ from }) => from)]
    .map(
      ([entry, items]) =>
        `export { ${listed(items).join(', ')} } from '${specifier(BARREL, entry)}';`
    )
    .join('\n')
    .concat('\n')
);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
rollup(packages);
await finish(resolve(out, SHARED));
for (const [entry, items] of local) {
  const file = resolve(out, entry);
  await mkdir(dirname(file), { recursive: true });
  let from = relative(dirname(file), resolve(out, SHARED)).replace(/\.d\.ts$/, '.js');
  if (!from.startsWith('.')) from = `./${from}`;
  await writeFile(
    file,
    items.length ? `export { ${listed(items).join(', ')} } from '${from}';\n` : 'export {};\n'
  );
}
