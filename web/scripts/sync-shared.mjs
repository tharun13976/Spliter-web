// Re-copies the shared reference code from docs/ into web/src/api (run after a change in docs/).
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
const docs = new URL('../../docs/', import.meta.url);
const api = new URL('../src/api/', import.meta.url);
copyFileSync(new URL('api/spliter-api.d.ts', docs), new URL('spliter-api.d.ts', api));
for (const f of ['money', 'rules', 'invite', 'backup', 'spliterClient']) copyFileSync(new URL(`pwa/${f}.ts`, docs), new URL(`${f}.ts`, api));
const client = new URL('spliterClient.ts', api);
writeFileSync(client, readFileSync(client, 'utf8').replace("'../api/spliter-api.d.ts'", "'./spliter-api.d.ts'"));
// Test vectors (docs/test-vectors/*.json) are used directly by Vitest through src/core/vectors.ts;
// warn loudly if they are absent, because every vector gate depends on them.
if (!existsSync(new URL('test-vectors/', docs))) console.warn('WARNING: docs/test-vectors/ is missing - vector tests will be skipped');
console.log('shared code synced');
