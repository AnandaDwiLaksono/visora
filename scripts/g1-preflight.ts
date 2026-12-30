import { preflightG1, readinessG1, recordG1Approval } from '../backend/g1-live.ts';
import { ProviderError } from '../backend/provider.ts';

try {
  const args = process.argv.slice(2);
  const result = !args.length ? await preflightG1() : args.length === 1 && args[0] === '--readiness' ? await readinessG1()
    : args.length === 3 && args[0] === '--record-owner-approval' ? await recordG1Approval(args[1], args[2])
    : (() => { throw new ProviderError('usage'); })();
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(JSON.stringify({ status: 'BLOCKED', error: error instanceof ProviderError ? error.code : 'local_evidence_error' }));
  process.exitCode = 1;
}
