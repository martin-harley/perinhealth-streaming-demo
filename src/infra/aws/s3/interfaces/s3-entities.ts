/**
 * Typed shapes for S3 file listing and error handling.
 */

export interface S3FileItem {
  Key: string;
  LastModified?: Date;
  Size?: number;
  ETag?: string;
}

/**
 * Thrown by IS3Service implementations when a requested key does not exist.
 * Replaces the duck-typed error detection (checking .Code, .name, errorMessage strings)
 * in call sites — they can simply catch S3NotFoundError.
 */
export class S3NotFoundError extends Error {
  constructor(key: string, bucket?: string) {
    super(`S3 object not found: ${bucket ? `${bucket}/` : ''}${key}`);
    this.name = 'S3NotFoundError';
    Object.setPrototypeOf(this, S3NotFoundError.prototype);
  }
}
