import { defineConfig } from 'rolldown'

export default defineConfig({
  input: 'src/index.ts',
  platform: 'node',
  resolve: {
    conditionNames: ['development', 'node', 'import', 'default'],
  },
  output: { format: 'esm', dir: 'dist', sourcemap: true, cleanDir: true },
  external: (id) => !id.startsWith('.') && !id.startsWith('/') && !id.startsWith('@repo/'),
})
