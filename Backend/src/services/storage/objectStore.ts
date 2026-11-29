/** Where report files and JSON documents are kept: an S3 bucket or a local folder. */
export interface ObjectStore {
  /**
   * Saves an object, replacing any previous version.
   * @param key - Object key, e.g. "reports/<id>.json"
   * @param body - Contents
   * @param contentType - MIME type
   * @returns Where it was saved (for logs), e.g. "s3://bucket/key"
   */
  put(key: string, body: Buffer | string, contentType: string): Promise<string>;
  /**
   * Reads an object.
   * @param key - Object key
   * @returns Its contents, or null if it does not exist
   */
  get(key: string): Promise<Buffer | null>;
  /**
   * Checks whether an object exists.
   * @param key - Object key
   */
  exists(key: string): Promise<boolean>;
}
