import type { ValidationReport } from "../src/core/transit/validate";

/** Prints a validation report: every error, and warnings counted by type unless `verbose`. */
export function printReport({ errors, warnings, summary }: ValidationReport, verbose = false): void {
  console.log(
    `${errors.length === 0 ? "✓ No errors" : `✗ ${errors.length} error(s)`}: ${summary.stops} stops, ` +
      `${summary.routes} routes (${summary.routes_verified} verified), ${summary.unreachable_pairs} unreachable stop pairs`
  );
  for (const error of errors) console.log(`  error: ${error.message}`);
  if (verbose) {
    for (const warning of warnings) console.log(`  warning: ${warning.message}`);
    return;
  }
  const byCode = new Map<string, string[]>();
  for (const { code, message } of warnings) byCode.set(code, [...(byCode.get(code) ?? []), message]);
  for (const [code, messages] of byCode) {
    console.log(`  ${messages.length} warning(s), ${code}. First: ${messages[0]}`);
  }
}
