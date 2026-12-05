export type ErrorCode =
  | "INVALID_ARGUMENT"
  | "MANIFEST_NOT_FOUND"
  | "MANIFEST_INVALID"
  | "PROFILE_ERROR"
  | "SKILL_NOT_FOUND"
  | "SKILL_AMBIGUOUS"
  | "COLLISION_ERROR"
  | "EDITED_COPY"
  | "PRUNE_FAILED"
  | "MISE_ERROR"
  | "EXTERNAL_COMMAND_ERROR"
  | "AUDIT_FAILED"
  | "IO_ERROR"
  | "UNEXPECTED";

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
    switch (this.code) {
      case "INVALID_ARGUMENT":
      case "MANIFEST_NOT_FOUND":
      case "MANIFEST_INVALID":
      case "PROFILE_ERROR":
        return 2;
      case "SKILL_NOT_FOUND":
      case "SKILL_AMBIGUOUS":
      case "COLLISION_ERROR":
      case "EDITED_COPY":
      case "PRUNE_FAILED":
      case "MISE_ERROR":
      case "EXTERNAL_COMMAND_ERROR":
      case "AUDIT_FAILED":
      case "IO_ERROR":
      case "UNEXPECTED":
        return 1;
    }
  }
}

export function invalidArgument(message: string, hint?: string): never {
  throw new RegistryError("INVALID_ARGUMENT", message, { hint });
}
