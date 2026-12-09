import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..')
const VENDOR = join(ROOT, 'vendor')
const CACHE = join(VENDOR, '.downloads')

interface Blob {
  readonly url: string
  readonly sha256: string
  readonly headers?: () => Promise<Record<string, string>>
}

interface Part {
  readonly name: string
  readonly blobs: readonly Blob[]
  readonly inputs?: readonly string[]
  readonly unpack: (archives: readonly string[], into: string) => Promise<void>
}

const run = async (cmd: string[]) => {
  const proc = Bun.spawn(cmd, { stderr: 'inherit' })
  if ((await proc.exited) !== 0) throw new Error(`${cmd.join(' ')} failed`)
}

const untar = async (archive: string, into: string, ...args: string[]) => {
  await mkdir(into, { recursive: true })
  await run(['tar', '-xf', archive, '-C', into, ...args])
}

const dockerHubToken = (image: string) => async () => {
  const res = await fetch(`https://auth.docker.io/token?service=registry.docker.io&scope=repository:${image}:pull`)
  const { token } = (await res.json()) as { token: string }
  return { authorization: `Bearer ${token}` }
}

const layers = (image: string, digests: readonly string[]): Blob[] =>
  digests.map((digest) => ({
    url: `https://registry-1.docker.io/v2/${image}/blobs/sha256:${digest}`,
    sha256: digest,
    headers: dockerHubToken(image),
  }))

const NOT_AT_RUNTIME = ['*.map', '*.d.ts', '*.d.mts', '*.d.cts', '*.md', '*.gz']

const SHIMS = [
  { name: 'isolated-vm', under: 'server' },
  { name: 'ibm_db', under: 'plugins' },
]

async function replaceNative(app: string): Promise<void> {
  for (const { name, under } of SHIMS) {
    const target = join(app, under, 'node_modules', name)
    await rm(target, { recursive: true, force: true })
    await cp(join(ROOT, 'shims', name), target, { recursive: true })
  }
}

const PATCHES = [
  {
    file: join('server', 'dist', 'scripts', 'create-database.js'),
    from: "checkCommandAvailable('createdb');",
    to: '',
  },
  {
    file: join('server', 'dist', 'src', 'helpers', 'utils.helper.js'),
    from: ".replace(/-+$/, '');\n}",
    to: ".replace(/-+$/, '') || `workspace-${Date.now().toString(36)}`;\n}",
  },
]

async function applyPatches(app: string): Promise<void> {
  for (const { file, from, to } of PATCHES) {
    const path = join(app, file)
    const code = await readFile(path, 'utf8')
    if (!code.includes(from)) throw new Error(`${file}: the code to patch is not there`)
    await writeFile(path, code.replace(from, to))
  }
}

async function prune(app: string): Promise<void> {
  for (const pattern of NOT_AT_RUNTIME) await run(['find', app, '-type', 'f', '-name', pattern, '-delete'])
  const pyodide = join(app, 'frontend', 'build', 'assets', 'libs', 'pyodide-0.23.2')
  for (const name of await readdir(pyodide)) {
    if (/\.(whl|tar)$/.test(name) || (name.endsWith('.zip') && name !== 'python_stdlib.zip')) await rm(join(pyodide, name))
  }
}

const PARTS: readonly Part[] = [
  {
    name: 'postgres',
    blobs: [
      {
        url: 'https://github.com/theseus-rs/postgresql-binaries/releases/download/17.12.0/postgresql-17.12.0-x86_64-unknown-linux-gnu.tar.gz',
        sha256: 'af316b6e42266ec0a153bdc9194e0b1b5f12c9ce4f0b13d9a96dfca77d9aaecc',
      },
    ],
    unpack: async ([archive], into) => {
      await untar(archive!, into, '--strip-components=1')
      await rm(join(into, 'include'), { recursive: true, force: true })
    },
  },
  {
    name: 'postgrest',
    blobs: [
      {
        url: 'https://github.com/PostgREST/postgrest/releases/download/v12.2.0/postgrest-v12.2.0-linux-static-x64.tar.xz',
        sha256: '4e28db03e3ce7a623a2d69ec279d099eaff75b75ff252b40742dd34935484a02',
      },
    ],
    unpack: ([archive], into) => untar(archive!, into),
  },
  {
    name: 'valkey',
    blobs: [
      {
        url: 'https://download.valkey.io/releases/valkey-8.1.4-jammy-x86_64.tar.gz',
        sha256: 'd536d948483e3742780da9bb0cdc8f192ccd84dffc42505d29ccc412d4a55fac',
      },
    ],
    unpack: ([archive], into) => untar(archive!, into, '--strip-components=1'),
  },
  {
    name: 'tooljet',
    blobs: layers('tooljet/tooljet-ce', [
      '0ab08e74a861f531878bf711a0feaf4b3a0abeeaa00b07bf6fee5b452f59a976',
      'bd37ae923fefc0cf793facb1888d6ecab25b029f65afc1dec3cac813157d5dc2',
      'ef3ce6ed8b1e2cd906135bea33b9f8e196f4f704ef4810b61d07f8f98f496204',
      'd89d140b3f39b44b91f20376141eabaf33dfbad91ed93ad973a0db70c1c5c8e5',
      '2aa98093e40e564b1e10e94f39d7f17d97915cd0a0cde2615ae015c94321510a',
      'fba747272e28c4be422e8ac3e9a647ea0cd23334f2d7226dcb1817ccccc44f3f',
      '88475a539a9701872b7cca891f930a565ad87ce7823d821a62c18c435c2df62c',
      '9f2b49fb01a7d33e39297a5502f2a731d01e14fbde62acba1dc4188d1f254b31',
      'a953c859c06b51e5d13cc0e1c66b78e2e15165653487b8ffbffec043fd51fb0e',
      '7e0c829993a99bea81e29da775aad39c496389d3f0f6581c6ce849c360d4d6f7',
      '3dda5ac2229620f494c099cfbd3044c932f4820c4ebdb2e0b301ac1f798ddf43',
      '28f34ab43c9e47e93210efb29272338babf964ef05b6693c2545b09235af0ef6',
      '739867efddd5faba3f6c2a41d15a03f071b423e0bbf2c4cb57eb1ae8a720f264',
      'a7a84d47476b64d3c7c753f49ac104336bf73383ba865d09b0e840f9ffe5f2ee',
      '9b6df059ba83f5c4cc57ff948bc7058ab30fe872fbf737bb04c7af43cc86f3bd',
      '3628ebcbc9f9740498bc09c7fb68058b6d638244fd6cfa6c62f1487ff70d86d3',
    ]),
    inputs: [import.meta.path, ...SHIMS.map(({ name }) => join(ROOT, 'shims', name, 'index.js'))],
    unpack: async (archives, into) => {
      for (const archive of archives) await untar(archive, into, '--strip-components=1', '--wildcards', 'app/*')
      await prune(into)
      await replaceNative(into)
      await applyPatches(into)
    },
  },
]

const sha256Of = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

async function download(blob: Blob): Promise<string> {
  const file = join(CACHE, blob.sha256.slice(0, 16))
  if (existsSync(file) && sha256Of(await readFile(file)) === blob.sha256) return file
  console.log(`vendor: downloading ${blob.url}`)
  const res = await fetch(blob.url, { headers: (await blob.headers?.()) ?? {} })
  if (!res.ok) throw new Error(`${blob.url}: HTTP ${res.status}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  const sha256 = sha256Of(bytes)
  if (sha256 !== blob.sha256) throw new Error(`${blob.url}: sha256 ${sha256}, expected ${blob.sha256}`)
  await mkdir(CACHE, { recursive: true })
  await writeFile(`${file}.part`, bytes)
  await rename(`${file}.part`, file)
  return file
}

async function install(part: Part): Promise<void> {
  const inputs = await Promise.all((part.inputs ?? []).map((file) => readFile(file)))
  const version = [...part.blobs.map((b) => b.sha256), ...inputs.map(sha256Of)].join(',')
  const stamp = join(VENDOR, `.${part.name}.sha256`)
  if (existsSync(stamp) && (await Bun.file(stamp).text()) === version) return
  const archives = []
  for (const blob of part.blobs) archives.push(await download(blob))
  const into = join(VENDOR, part.name)
  await rm(into, { recursive: true, force: true })
  await part.unpack(archives, into)
  await writeFile(stamp, version)
  console.log(`vendor: ${part.name} ready`)
}

for (const part of PARTS) await install(part)
