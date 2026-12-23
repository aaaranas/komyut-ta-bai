import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Points the file store at an empty temporary directory. Import before anything that loads the store. */
export const TEST_DATA_DIR = mkdtempSync(join(tmpdir(), "komyut-flow-test-"));
process.env.KOMYUT_DATA_DIR = TEST_DATA_DIR;
delete process.env.DATABASE_URL;
