import { S3FileItem } from './s3-entities';

export interface IS3Service {
  uploadFile(key: string, file: Buffer, contentType?: string, bucket?: string): Promise<void>;
  deleteFile(key: string, bucket?: string): Promise<void>;
  /** Throws S3NotFoundError if the key does not exist. */
  getFile(key: string, bucket?: string): Promise<Buffer>;
  listFiles(prefix: string, bucket?: string): Promise<S3FileItem[]>;
  copyFile(sourceKey: string, destinationKey: string, bucket?: string): Promise<void>;
  getSignedUrl(key: string, expiresIn?: number, bucket?: string): Promise<string>;
  getObjectContentType(key: string, bucket?: string): Promise<string | undefined>;
  uploadFileWithMD5(
    key: string,
    file: Buffer,
    contentType?: string,
    bucket?: string,
  ): Promise<void>;
}
