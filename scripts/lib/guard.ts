// Scripts that call the model cost money, so they only run when asked with --yes.
export type Guard = { proceed: boolean; message: string };

export function spendGuard(argv: string[], what: string, calls: number): Guard {
  if (argv.includes("--yes")) return { proceed: true, message: `Running: ${what} (${calls} model calls).` };
  return {
    proceed: false,
    message: `${what} would make up to ${calls} real model calls, which costs money.\nNothing was run. Re-run with --yes to go ahead.`,
  };
}

export function argValue(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}
