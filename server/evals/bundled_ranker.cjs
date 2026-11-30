// Calls the actual mobile suggestion functions for the fictional benchmark.
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { createRequire } = require('node:module');
const { createInterface } = require('node:readline');
const { runInNewContext } = require('node:vm');
const mobile = resolve(__dirname, '../../mobile');
const mobileRequire = createRequire(resolve(mobile, 'package.json'));
const ts = mobileRequire('typescript');
const weights = require(resolve(mobile, 'src/bill-check-model.json'));
const source = readFileSync(resolve(mobile, 'src/bill-checks.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
});
const exportsForRanker = {};
runInNewContext(outputText, {
  exports: exportsForRanker,
  require(name) {
    if (name === './bill-check-model.json') return weights;
    throw Error('Unexpected ranker dependency');
  },
});
const { billSuggestions, rankBillSuggestions, suggestSupportingDocument } = exportsForRanker;
const input = createInterface({ input: process.stdin });
process.stdout.write(JSON.stringify({ ready: true }) + "\n");
input.on("line", line => {
  const { snapshot, actions } = JSON.parse(line);
  const candidates = billSuggestions(snapshot).flatMap(candidate => {
    const id = candidate.action.type === 'finding'
      ? snapshot.findings.find(finding => finding.id === candidate.action.id)?.check
      : candidate.features[2] ? 'duplicates' : candidate.features[1] ? 'line_arithmetic' : undefined;
    return actions.includes(id) ? [{ id, ...candidate }] : [];
  });
  const best = candidates[rankBillSuggestions(candidates)]?.id;
  const document = suggestSupportingDocument(snapshot);
  const ask = { policy: 'ask_policy', service_record: 'ask_service_record' }[document?.kind];
  process.stdout.write(JSON.stringify({ action: best ?? (actions.includes(ask) ? ask : null) }) + '\n');
});
