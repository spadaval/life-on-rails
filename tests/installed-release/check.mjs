// Check each JavaScript entry point, including workers launched in a separate process.
// The product TypeScript has its own strict tsconfig and is checked by pnpm typecheck.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const dir = fileURLToPath(new URL('.', import.meta.url));
const files = readdirSync(dir).filter(name => name.endsWith('.mjs')).map(name => dir + name);
const program = ts.createProgram(files, {
  allowJs: true, checkJs: true, noEmit: true, allowImportingTsExtensions: true,
  module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
  target: ts.ScriptTarget.ES2024, types: ['node'],
});
const errors = [...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()];
for (const name of files) {
  const file = program.getSourceFile(name);
  if (!file) throw Error('Missing release fixture: ' + name);
  errors.push(...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file));
}
if (errors.length) {
  process.stderr.write(ts.formatDiagnostics(errors, {
    getCurrentDirectory: ts.sys.getCurrentDirectory,
    getCanonicalFileName: name => name,
    getNewLine: () => '\n',
  }));
  process.exitCode = 1;
}
