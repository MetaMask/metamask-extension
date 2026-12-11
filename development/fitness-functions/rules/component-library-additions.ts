import { COMPONENT_LIBRARY_REGEX } from '../common/constants';
import {
  filterDiffFileCreations,
  restrictedFilePresent,
} from '../common/shared';

function preventComponentLibraryFileAdditions(diff: string): boolean {
  const diffAdditions = filterDiffFileCreations(diff);
  if (restrictedFilePresent(diffAdditions, COMPONENT_LIBRARY_REGEX)) {
    return false;
  }
  return true;
}

export { preventComponentLibraryFileAdditions };
