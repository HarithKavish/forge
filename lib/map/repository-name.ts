/** Exactly "owner/name", in GitHub's own alphabet, with no "." or ".." segment. */
export function isRepositoryName(value: string): boolean {
  const parts = value.split("/");
  return parts.length === 2 && parts.every((p) => /^[A-Za-z0-9_.-]+$/.test(p) && p !== "." && p !== "..");
}
