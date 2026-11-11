import type { Queryable } from '../db/pool.js';
import type { Explanation, Flag, SeeDoctor, Source } from '../types/models.js';

interface ExplanationRow {
  id: string;
  test_result_id: string | null;
  kind: 'test' | 'summary';
  flag: Flag | null;
  title: string;
  body: string;
  tips: string[];
  doctor_questions: string[];
  see_doctor: SeeDoctor;
  sources: (Source & Record<string, unknown>)[];
  generated_by: 'ai' | 'template';
  created_at: Date;
}

/**
 * Lists a report's explanations: the summary first, then one per test.
 * Source entries are trimmed to name and url so internal ids stay on the server.
 * @param db - Pool or transaction client
 * @param reportId - The report
 * @returns The explanations
 */
export async function listExplanations(db: Queryable, reportId: string): Promise<Explanation[]> {
  const { rows } = await db.query<ExplanationRow>(
    `SELECT e.id, e.test_result_id, e.kind, e.flag, e.title, e.body, e.tips, e.doctor_questions, e.see_doctor,
            e.sources, e.generated_by, e.created_at
       FROM explanations e
       LEFT JOIN test_results t ON t.id = e.test_result_id
      WHERE e.report_id = $1
      ORDER BY (e.kind = 'summary') DESC, t.position NULLS LAST, e.created_at`,
    [reportId],
  );
  return rows.map((row) => ({
    id: row.id,
    testResultId: row.test_result_id,
    kind: row.kind,
    flag: row.flag,
    title: row.title,
    body: row.body,
    tips: row.tips,
    doctorQuestions: row.doctor_questions,
    seeDoctor: row.see_doctor,
    sources: row.sources.map((source) => ({ name: source.name, url: source.url })),
    generatedBy: row.generated_by,
    createdAt: row.created_at.toISOString(),
  }));
}

/**
 * Removes a report's explanations, so a re-explain never shows stale ones.
 * @param db - Pool or transaction client
 * @param reportId - The report
 */
export async function deleteExplanations(db: Queryable, reportId: string): Promise<void> {
  await db.query('DELETE FROM explanations WHERE report_id = $1', [reportId]);
}
