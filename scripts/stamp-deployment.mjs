import { writeFile } from 'node:fs/promises';

await writeFile(new URL('../public/deployment.json', import.meta.url), JSON.stringify({ builtAt: Date.now() }) + '\n');
