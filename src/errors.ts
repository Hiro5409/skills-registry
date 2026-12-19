export type ErrorCode =
  | "INVALID_ARGUMENT"
  | "MANIFEST_INVALID"
  | "PROFILE_ERROR"
  | "SKILL_NOT_FOUND"
  | "LOCAL_EDIT"
  | "NOT_CLEAN"
  | "MISE_ERROR"
  | "EXTERNAL_COMMAND_ERROR"
  | "AUDIT_FAILED"
  | "IO_ERROR";

const USAGE_ERRORS = new Set<ErrorCode>(["INVALID_ARGUMENT", "MANIFEST_INVALID", "PROFILE_ERROR"]);

export function isErrno(error: unknown, ...codes: string[]): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string" &&
    codes.includes(error.code)
  );
}

export class RegistryError extends Error {
  readonly code: ErrorCode;
  readonly hint?: string;

  constructor(code: ErrorCode, message: string, options: { cause?: unknown; hint?: string } = {}) {
    super(message, { cause: options.cause });
    this.name = "RegistryError";
    this.code = code;
    this.hint = options.hint;
  }

  get exitCode(): number {
    return USAGE_ERRORS.has(this.code) ? 2 : 1;
  }
}

export function invalidArgument(message: string): never {
  throw new RegistryError("INVALID_ARGUMENT", message);
}

export function printError(error: unknown): number {
  if (!(error instanceof RegistryError)) {
    const message =
      error instanceof AggregateError
        ? "Invalid command or arguments. Run the command with --help."
        : error instanceof Error
          ? error.message
          : String(error);
    console.error(message);
    return error instanceof AggregateError ? 2 : 1;
  }
  console.error(`${error.code}: ${error.message}${error.hint ? `\nHint: ${error.hint}` : ""}`);
  return error.exitCode;
}
