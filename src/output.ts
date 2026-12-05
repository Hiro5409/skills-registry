import { RegistryError } from "./errors.ts";

export type OutputFormat = "text" | "json";

export function errorFormat(argv: string[]): OutputFormat {
  let format: OutputFormat = "text";
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--") break;
    if (arg === "--format" || arg === "-f") {
      format = argv[index + 1] === "json" ? "json" : "text";
      index += 1;
    } else if (arg?.startsWith("--format=") || arg?.startsWith("-f=")) {
      format = arg.slice(arg.indexOf("=") + 1) === "json" ? "json" : "text";
    }
  }
  return format;
}

export function printError(error: unknown, format: OutputFormat): number {
  const value =
    error instanceof RegistryError
      ? error
      : error instanceof AggregateError
        ? new RegistryError(
            "INVALID_ARGUMENT",
            "Invalid command or arguments. Run the command with --help.",
            { cause: error },
          )
        : new RegistryError(
            "UNEXPECTED",
            error instanceof Error ? error.message : "An unexpected error occurred.",
            { cause: error },
          );
  const details = {
    code: value.code,
    message: value.message,
    exitCode: value.exitCode,
    ...(value.hint ? { hint: value.hint } : {}),
  };
  if (format === "json") {
    console.error(JSON.stringify({ error: details }, null, 2));
  } else {
    const hintLine = value.hint ? `\nHint: ${value.hint}` : "";
    console.error(`${value.code}: ${value.message}${hintLine}`);
  }
  return value.exitCode;
}
