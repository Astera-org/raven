import { CliError } from "#src/errors.js";

/** The server's 404 for a publication whose latest version is published. */
export function isNoDraftError(error: unknown): error is CliError {
  if (!(error instanceof CliError)) return false;
  const { status, body } = (error.details ?? {}) as {
    status?: number;
    body?: { errors?: { draft?: unknown } };
  };
  return status === 404 && body?.errors?.draft !== undefined;
}
