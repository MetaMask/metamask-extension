import { generateModifyFilesDiff } from '../common/test-data';
import { preventAttributionChanges } from './attribution-changes';

const featurePr = { BASE_REF: 'main', GITHUB_HEAD_REF: 'feat/thing' };

describe('preventAttributionChanges()', (): void => {
  it('passes when a feature PR does not touch attribution.txt', (): void => {
    const diff = generateModifyFilesDiff('ui/index.ts', 'foo');

    expect(preventAttributionChanges(diff, featurePr)).toBe(true);
  });

  it('fails when a feature PR into main modifies attribution.txt', (): void => {
    const diff = [
      generateModifyFilesDiff('ui/index.ts', 'foo'),
      generateModifyFilesDiff('attribution.txt', 'some-lib MIT'),
    ].join('');

    expect(preventAttributionChanges(diff, featurePr)).toBe(false);
  });

  it('ignores files that merely contain the name', (): void => {
    const diff = generateModifyFilesDiff('docs/attribution.txt.md', 'foo');

    expect(preventAttributionChanges(diff, featurePr)).toBe(true);
  });

  it('allows release branches to update attribution.txt', (): void => {
    const diff = generateModifyFilesDiff('attribution.txt', 'some-lib MIT');

    expect(
      preventAttributionChanges(diff, {
        BASE_REF: 'main',
        GITHUB_HEAD_REF: 'release/13.0.0',
      }),
    ).toBe(true);
    expect(
      preventAttributionChanges(diff, {
        BASE_REF: 'stable',
        GITHUB_HEAD_REF: 'x',
      }),
    ).toBe(true);
  });

  it('is skipped outside pull requests (no BASE_REF)', (): void => {
    const diff = generateModifyFilesDiff('attribution.txt', 'some-lib MIT');

    expect(preventAttributionChanges(diff, {})).toBe(true);
  });
});
