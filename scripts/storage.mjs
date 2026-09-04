import { resolve } from 'node:path';
import { backupDatabase, restoreDatabase, verifyDatabase } from '../server/storage.mjs';

const [command, ...args] = process.argv.slice(2);
const options = {};
try {
  for (let i = 0; i < args.length; i += 2) {
    if (!/^--(source|dir|keep|from|to)$/.test(args[i]) || !args[i + 1] || args[i + 1].startsWith('--')) throw new Error('Expected named options and values');
    options[args[i].slice(2)] = args[i + 1];
  }
  let result;
  if (command === 'backup') result = await backupDatabase(options.source || process.env.VH_DB_PATH || resolve('vibesuite.db'), {
    directory: options.dir || process.env.VH_BACKUP_DIR || 'backups',
    ...(options.keep !== undefined ? { keep: Number(options.keep) } : {}),
  });
  else if (command === 'restore' && options.from && options.to) result = await restoreDatabase(options.from, options.to);
  else if (command === 'verify' && options.source) result = verifyDatabase(options.source);
  else throw new Error('Use backup [--source db --dir backups --keep 7], restore --from backup.db --to NEW.db, or verify --source db');
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(`Storage operation failed: ${error.message}`);
  process.exitCode = 1;
}
