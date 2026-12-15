/**
 * Benchmark: Useful Screen Ready, home
 */

import type { BenchmarkResults } from '../../../../../shared/constants/benchmarks';
import type { PageLoadBenchmarkOptions } from '../../utils/types';
import { runUsefulScreenReady } from './useful-screen-ready';

export async function run(
  options: PageLoadBenchmarkOptions,
): Promise<BenchmarkResults> {
  return runUsefulScreenReady('home', options);
}
