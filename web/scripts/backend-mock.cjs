const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const testDirectory = path.resolve(__dirname, '../needed/backend/test');
const testFiles = ['run.js', 'invites.js', 'expenses.js', 'v8.js'];
const cache = new Map();

function loadCommonJs(filename) {
  const resolved = path.resolve(filename.endsWith('.js') ? filename : `${filename}.js`);
  if (cache.has(resolved)) return cache.get(resolved).exports;

  const currentModule = { exports: {} };
  cache.set(resolved, currentModule);
  const localRequire = (specifier) => {
    if (specifier.startsWith('./') || specifier.startsWith('../')) {
      return loadCommonJs(path.resolve(path.dirname(resolved), specifier));
    }
    return require(specifier);
  };
  const source = fs.readFileSync(resolved, 'utf8');
  const wrap = vm.runInThisContext(
    `(function (exports, require, module, __filename, __dirname) { ${source}\n})`,
    { filename: resolved },
  );
  wrap(currentModule.exports, localRequire, currentModule, resolved, path.dirname(resolved));
  return currentModule.exports;
}

const [command, ...args] = process.argv.slice(2);
if (command === 'serve') {
  process.argv[2] = args[0] ?? '8787';
  loadCommonJs(path.join(testDirectory, 'serve.js'));
} else {
  const requested = command ? [command, ...args] : testFiles;
  const unknown = requested.filter((name) => !testFiles.includes(name));
  if (unknown.length) {
    console.error(`Unknown mock test: ${unknown.join(', ')}`);
    process.exitCode = 2;
  } else {
    for (const filename of requested) loadCommonJs(path.join(testDirectory, filename));
  }
}
