export type PatchedFile = {
  path: string;
  /** Where the file came from; differs from `path` for a rename. */
  oldPath: string;
  /** Abbreviated blob hash of the file after the patch (the `index a..b` line); empty without one. */
  newBlob: string;
  deleted: boolean;
};

const POLICY_PATH = /^lavamoat\/webpack\/.+\/policy\.json$/u;

/** Files a `git diff` patch touches, with the blob hash each should end up as. */
export function parsePatchFiles(patch: string): PatchedFile[] {
  const files: PatchedFile[] = [];

  for (const line of patch.split(/\r?\n/u)) {
    if (line.startsWith('diff --git ')) {
      const header = /^diff --git a\/(.+) b\/(.+)$/u.exec(line);
      // A quoted path (spaces, non-ASCII) would otherwise drop out of the path check.
      if (!header) {
        throw new Error(`Unreadable patch header: ${line}`);
      }
      files.push({
        path: header[2],
        oldPath: header[1],
        newBlob: '',
        deleted: false,
      });
      continue;
    }
    const file = files[files.length - 1];
    if (file && line.startsWith('deleted file mode')) {
      file.deleted = true;
    }
    // Renames and mode changes have no index line, so every file starts from its header.
    const index = /^index [0-9a-f]+\.\.([0-9a-f]+)/u.exec(line);
    if (file && index) {
      file.newBlob = index[1];
    }
  }

  return files;
}

/** Paths outside the webpack policy files, which a policy patch must never touch. */
export function unexpectedPaths(files: PatchedFile[]): string[] {
  return files
    .flatMap(({ path, oldPath }) => [oldPath, path])
    .filter((path, position, all) => all.indexOf(path) === position)
    .filter((path) => !POLICY_PATH.test(path));
}

/** Files whose blob hash after applying does not match the patch's `+` side. */
export function hashMismatches(
  files: PatchedFile[],
  hashOf: (path: string) => string,
): PatchedFile[] {
  // Blob hashes in a patch are abbreviated, so compare by prefix.
  return files.filter(
    ({ path, newBlob, deleted }) =>
      !deleted && !hashOf(path).startsWith(newBlob),
  );
}
