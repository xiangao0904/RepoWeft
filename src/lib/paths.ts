/** Separator the operating system's shell expects in a path. */
export function shellSeparator(): "\\" | "/" {
  return typeof navigator !== "undefined" &&
    navigator.userAgent.includes("Windows")
    ? "\\"
    : "/";
}

/**
 * Joins a repository root and a repository-relative path into an absolute path.
 *
 * Windows shell APIs reject mixed separators: `ILCreateFromPathW` returns null
 * for `C:\repo/src/file.ts` even though the file exists, and the opener plugin
 * turns that into a failure, so "reveal in folder" silently does nothing. Both
 * halves are normalised to one separator before they are joined.
 */
export function absolutePath(
  root: string,
  relative: string,
  separator: "\\" | "/" = shellSeparator(),
): string {
  const head = root.replace(/[\\/]+$/, "").replace(/[\\/]+/g, separator);
  const tail = relative.replace(/[\\/]+/g, separator);
  return `${head}${separator}${tail}`;
}
