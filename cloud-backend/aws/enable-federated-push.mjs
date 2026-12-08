// Apply to a downloaded, hash-verified OosMobileBackend Lambda bundle. Deploy
// the result only to Http and Delivery; ingestion and all schedules are unchanged.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const directory=process.argv[2];
if(!directory)throw Error('Usage: node enable-federated-push.mjs <staged-bundle-directory>');
const file=resolve(directory,'index.cjs');
const source=await readFile(file,'utf8');
const before='if (!credentials.project_id || !credentials.private_key)';
const after='if (!credentials.project_id || (!credentials.private_key && credentials.type !== "external_account"))';
if(source.split(before).length!==2)throw Error('The deployed sender differs from the reviewed version; inspect it before patching.');
await writeFile(file,source.replace(before,after));
console.log('Enabled Google workload identity federation for native push credentials.');
