import { build } from 'esbuild'

await build({
  entryPoints: ['mcp/server.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  outfile: 'dist-mcp/server.js',
  packages: 'external',
  banner: {
    js: '#!/usr/bin/env node',
  },
})

console.error('Built dist-mcp/server.js')
