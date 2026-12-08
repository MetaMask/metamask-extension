import {
  generateModifyFilesDiff,
  generateCreateFileDiff,
} from '../common/test-data';
import { preventComponentLibraryFileAdditions } from './component-library-additions';

describe('preventComponentLibraryFileAdditions()', (): void => {
  it('passes when receiving an empty diff', (): void => {
    const hasRulePassed = preventComponentLibraryFileAdditions('');

    expect(hasRulePassed).toBe(true);
  });

  it('passes when modifying an existing file in component-library', (): void => {
    const testDiff = [
      generateModifyFilesDiff(
        'ui/components/component-library/index.ts',
        'export { OldComponent } from "./old-component";',
        'export { UpdatedComponent } from "./updated-component";',
      ),
    ].join('');

    const hasRulePassed = preventComponentLibraryFileAdditions(testDiff);

    expect(hasRulePassed).toBe(true);
  });

  it('passes when deleting a file in component-library', (): void => {
    const testDiff = `
diff --git a/ui/components/component-library/old-component/old-component.tsx b/ui/components/component-library/old-component/old-component.tsx
deleted file mode 100644
index 1234567..0000000
--- a/ui/components/component-library/old-component/old-component.tsx
+++ /dev/null
@@ -1 +0,0 @@
-export const OldComponent = () => null;
`;

    const hasRulePassed = preventComponentLibraryFileAdditions(testDiff);

    expect(hasRulePassed).toBe(true);
  });

  it('passes when creating a new file in ui/components/ui', (): void => {
    const testDiff = [
      generateCreateFileDiff(
        'ui/components/ui/new-component/new-component.tsx',
        'export const NewComponent = () => null;',
      ),
    ].join('');

    const hasRulePassed = preventComponentLibraryFileAdditions(testDiff);

    expect(hasRulePassed).toBe(true);
  });

  it('fails when creating a new file directly in ui/components/component-library', (): void => {
    const testDiff = [
      generateCreateFileDiff(
        'ui/components/component-library/new-file.ts',
        'export const foo = "bar";',
      ),
    ].join('');

    const hasRulePassed = preventComponentLibraryFileAdditions(testDiff);

    expect(hasRulePassed).toBe(false);
  });

  it('fails when creating a new component in a nested folder under ui/components/component-library', (): void => {
    const testDiff = [
      generateModifyFilesDiff('ui/components/ui/index.ts', 'foo', 'bar'),
      generateCreateFileDiff(
        'ui/components/component-library/new-component/new-component.tsx',
        'export const NewComponent = () => null;',
      ),
    ].join('');

    const hasRulePassed = preventComponentLibraryFileAdditions(testDiff);

    expect(hasRulePassed).toBe(false);
  });
});
