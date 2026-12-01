const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const compiled = ts.transpileModule(readFileSync(path.resolve(__dirname, '../src/document-cache.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function fixture() {
  const root = 'file:///app/cache/';
  const removed = [];
  class File {
    constructor(uri) { this.uri = uri; this.name = uri.split('/').at(-1); }
    get exists() { return !removed.includes(this.uri); }
    delete() { removed.push(this.uri); }
  }
  class Directory extends File {
    constructor(parent, name) { super(parent.uri + name + '/'); }
  }
  const cache = { uri: root, list: () => [new File(root + 'fairbill-photo-123.jpg'), new File(root + 'other.jpg')] };
  const api = {};
  new Function('require', 'exports', compiled)(() => ({ Directory, File, Paths: { cache } }), api);
  return { ...api, root, removed };
}

test('release deletes only an app-owned picker copy and is safe to repeat', () => {
  const { releaseDocumentCopy, root, removed } = fixture();
  const uri = root + 'DocumentPicker/bill.pdf';
  releaseDocumentCopy({ uri });
  releaseDocumentCopy({ uri });
  for (const external of ['content://scanner/provider', 'file:///downloads/bill.pdf', root + 'DocumentPicker/../other.jpg',
    root + 'ImagePicker/%2e%2e', root + 'ImagePickerExtra/bill.jpg', root + 'DocumentPicker/.']) {
    releaseDocumentCopy({ uri: external });
  }
  assert.deepEqual(removed, [uri]);
});

test('startup cleanup removes abandoned picker and OCR copies without clearing unrelated cache', () => {
  const { clearDocumentCache, root, removed } = fixture();
  clearDocumentCache();
  assert.deepEqual(removed, [root + 'DocumentPicker/', root + 'ImagePicker/', root + 'fairbill-photo-123.jpg']);
});
