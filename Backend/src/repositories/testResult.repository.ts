import type { Queryable } from '../db/pool.js';
import type { Flag, TestResult } from '../types/models.js';

interface TestResultRow {
  id: string;
  position: number;
  raw_name: string;
  test_code: string | null;
  display_name: string | null;
  value_text: string;
  unit: string;
  ref_text: string;
  flag_on_report: string | null;
  confidence: number | null;
  page: number | null;
  user_edited: boolean;
  flag: Flag | null;
}

const COLUMNS =
  'id, position, raw_name, test_code, display_name, value_text, unit, ref_text, flag_on_report, confidence, page, user_edited, flag';

/**
 * Maps a database row to the client shape. The name shown is the catalog name when the
 * worker matched one, otherwise the name as printed.
 * @param row - A test_results row
 * @returns The test result
 */
function toTestResult(row: TestResultRow): TestResult {
  return {
    id: row.id,
    position: row.position,
    name: row.display_name ?? row.raw_name,
    rawName: row.raw_name,
    testCode: row.test_code,
    value: row.value_text,
    unit: row.unit,
    referenceRange: row.ref_text,
    flagOnReport: row.flag_on_report,
    confidence: row.confidence,
    page: row.page,
    userEdited: row.user_edited,
    flag: row.flag,
  };
}

/**
 * Lists a report's test rows in report order.
 * @param db - Pool or transaction client
 * @param reportId - The report
 * @returns The rows
 */
export async function listTestResults(db: Queryable, reportId: string): Promise<TestResult[]> {
  const { rows } = await db.query<TestResultRow>(
    `SELECT ${COLUMNS} FROM test_results WHERE report_id = $1 ORDER BY position`,
    [reportId],
  );
  return rows.map(toTestResult);
}

/** A row the user kept unchanged: only its position may move. */
export interface KeptRow {
  kind: 'kept';
  id: string;
  position: number;
}

/**
 * A row the user changed or added. Normalised fields (test_code, value_num, ref_low,
 * ref_high, flag) are cleared so the worker derives them again from what the user typed.
 */
export interface EditedRow {
  kind: 'edited';
  id: string | null;
  position: number;
  name: string;
  value: string;
  unit: string;
  referenceRange: string;
}

/**
 * Replaces a report's rows with the reviewed list. Kept rows stay as they are (including
 * the AI snapshot); edited rows keep their id and snapshot but get user_edited = true;
 * missing rows are deleted; new rows are inserted. Run inside a transaction.
 * @param db - Transaction client
 * @param reportId - The report
 * @param rows - The reviewed rows in display order
 */
export async function replaceTestResults(db: Queryable, reportId: string, rows: (KeptRow | EditedRow)[]): Promise<void> {
  const keepIds = rows.map((row) => row.id).filter((id): id is string => id !== null);
  await db.query('DELETE FROM test_results WHERE report_id = $1 AND NOT (id = ANY($2::uuid[]))', [reportId, keepIds]);

  for (const row of rows) {
    if (row.kind === 'kept') {
      await db.query('UPDATE test_results SET position = $3 WHERE id = $1 AND report_id = $2', [row.id, reportId, row.position]);
    } else if (row.id) {
      await db.query(
        `UPDATE test_results
            SET position = $3, raw_name = $4, display_name = NULL, test_code = NULL, value_text = $5, value_num = NULL,
                unit = $6, ref_text = $7, ref_low = NULL, ref_high = NULL, flag = NULL, user_edited = true
          WHERE id = $1 AND report_id = $2`,
        [row.id, reportId, row.position, row.name, row.value, row.unit, row.referenceRange],
      );
    } else {
      await db.query(
        `INSERT INTO test_results (report_id, position, raw_name, value_text, unit, ref_text, user_edited)
         VALUES ($1, $2, $3, $4, $5, $6, true)`,
        [reportId, row.position, row.name, row.value, row.unit, row.referenceRange],
      );
    }
  }
}
