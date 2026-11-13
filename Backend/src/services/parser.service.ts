import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { config } from '../config/index.js';
import type { UploadedReport } from '../types/report.js';

const execFileAsync = promisify(execFile);

/**
 * Runs the Python parser (Procession_script/parse_report.py) on a stored report.
 * The script reads the file from its location, parses it, and writes a JSON file
 * with the same name in the same folder.
 * Uses execFile with an argument list (no shell), so file names cannot inject commands.
 * @param filePath - Where the report file is stored
 * @param report - Metadata of the stored report, copied into the JSON
 * @returns Path of the JSON file the script wrote
 * @throws When Python is missing, the script fails, or it runs past the timeout
 */
export async function parseReportFile(filePath: string, report: UploadedReport): Promise<string> {
  const { stdout } = await execFileAsync(
    config.pythonBin,
    [config.parserScriptPath, filePath, '--meta', JSON.stringify(report)],
    { timeout: config.parserTimeoutMs },
  );
  return stdout.trim();
}
