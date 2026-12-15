/**
 * Benchmark: Useful Screen Ready, confirmation
 */

import type { BenchmarkResults } from '../../../../../shared/constants/benchmarks';
import type { PageLoadBenchmarkOptions } from '../../utils/types';
import { runUsefulScreenReady } from './useful-screen-ready';

export async function run(
  options: PageLoadBenchmarkOptions,
): Promise<BenchmarkResults> {
  return runUsefulScreenReady('confirmation', options);
}
