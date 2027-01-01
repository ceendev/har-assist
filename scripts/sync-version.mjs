import { readFile, writeFile } from 'node:fs/promises';

// npm version already updates the root manifest and lockfile.
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const cliPath = 'src/cli/manifest.json';
const cli = await readFile(cliPath, 'utf8');
const previous = JSON.parse(cli).version;
const readme = await readFile('README.md', 'utf8');
const references = [
    `Harcat ${previous} reads`,
    `[source for ${previous}]`,
    `https://github.com/ceendev/harcat/tree/v${previous}`
];
let updated = readme;
for (const text of references) {
    if (!updated.includes(text)) throw new Error('Missing README version reference: ' + text);
    updated = updated.replace(text, text.replace(previous, version));
}
const manifest = cli.replace(/("version"\s*:\s*)"[^"]*"/, (_, prefix) => prefix + JSON.stringify(version));
await writeFile(cliPath, manifest);
await writeFile('README.md', updated);
