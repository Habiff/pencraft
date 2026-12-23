// Builds the Windows UI Automation sidecar (desktop/sidecar/PencraftUia) and
// copies the single-file exe to resources/pencraft-uia.exe for packaging.
// Needs the .NET 8 SDK. Set DOTNET_EXE to point at a specific dotnet binary.

import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const projectDir = join(root, 'sidecar', 'PencraftUia')
const outDir = join(projectDir, 'out')
const dotnet = process.env.DOTNET_EXE || 'dotnet'

if (!existsSync(join(projectDir, 'PencraftUia.csproj'))) {
  console.error('Sidecar project was not found at desktop/sidecar/PencraftUia.')
  process.exit(1)
}

try {
  execFileSync(dotnet, [
    'publish',
    'PencraftUia.csproj',
    '-c', 'Release',
    '-r', 'win-x64',
    '--self-contained', 'true',
    '-p:PublishSingleFile=true',
    '-p:EnableWindowsTargeting=true',
    '-p:DebugType=none',
    '-o', outDir,
  ], {
    cwd: projectDir,
    stdio: 'inherit',
    env: { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' },
  })
} catch (error) {
  console.error('Could not build pencraft-uia.exe. Install the .NET 8 SDK (https://dotnet.microsoft.com/download/dotnet/8.0).')
  process.exit(1)
}

const built = join(outDir, 'pencraft-uia.exe')
if (!existsSync(built)) {
  console.error('pencraft-uia.exe was not produced by dotnet publish.')
  process.exit(1)
}
const target = join(root, 'resources', 'pencraft-uia.exe')
mkdirSync(dirname(target), { recursive: true })
copyFileSync(built, target)
console.log(`Sidecar ready: resources/pencraft-uia.exe (${(statSync(target).size / 1024 / 1024).toFixed(1)} MB)`)
