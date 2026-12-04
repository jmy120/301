import { promises as fs } from 'fs';
import { resolve } from 'path';
import { serializeParsedModelModule } from './exporter.js';
import { parseModelInput } from './input.js';

async function main(): Promise<void> {
  const [input, output, format = 'module'] = process.argv.slice(2);
  if (!input || !output || !['module', 'json'].includes(format)) {
    console.error('Usage: parse.cmd <input.xml|input.xmi|input.mdzip> <output> [module|json]');
    process.exitCode = 1;
    return;
  }
  const inputPath = resolve(input);
  const model = parseModelInput(await fs.readFile(inputPath), inputPath);
  const text = format === 'json' ? JSON.stringify(model, null, 2) : serializeParsedModelModule(model);
  await fs.writeFile(resolve(output), text, 'utf8');
  console.log(`Parsed ${model.statistics.elements} elements, ${model.statistics.relations} relations, ${model.statistics.diagrams} diagrams, and ${model.statistics.views} views to ${resolve(output)}`);
}

main().catch((error: Error) => {
  console.error(`Parse failed: ${error.message}`);
  process.exitCode = 1;
});
