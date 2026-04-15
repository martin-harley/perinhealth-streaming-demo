import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  CopyObjectCommand,
  ListObjectsV2Command,
  HeadObjectCommand,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { IS3Service } from './interfaces/s3.interface';
import * as crypto from 'crypto';

/**
 * S3 service implementation for AWS S3 operations.
 */
@Injectable()
export class S3Service implements IS3Service {
  private readonly s3Client: S3Client;
  private readonly defaultBucket: string;

  constructor(private readonly configService: ConfigService) {
    const awsConfig = this.configService.get<{
      region: string;
      credentials: { accessKeyId: string; secretAccessKey: string };
      s3: { buckets: { attachments: string } };
    }>('aws');
    if (!awsConfig) {
      throw new Error('AWS configuration is missing');
    }
    const config: S3ClientConfig = {
      region: awsConfig.region,
      credentials: awsConfig.credentials,
    };
    this.s3Client = new S3Client(config);
    this.defaultBucket = awsConfig.s3.buckets.attachments;
  }

  async uploadFile(
    key: string,
    file: Buffer,
    contentType: string = 'application/octet-stream',
    bucket?: string,
  ): Promise<void> {
    const command = new PutObjectCommand({
      Bucket: bucket || this.defaultBucket,
      Key: key,
      Body: file,
      ContentType: contentType,
    });
    await this.s3Client.send(command);
  }

  async uploadFileWithMD5(
    key: string,
    file: Buffer,
    contentType: string = 'application/octet-stream',
    bucket?: string,
  ): Promise<void> {
    const md5Hash = crypto.createHash('md5').update(file).digest('base64');
    const command = new PutObjectCommand({
      Bucket: bucket || this.defaultBucket,
      Key: key,
      Body: file,
      ContentType: contentType,
      ContentMD5: md5Hash,
    });
    await this.s3Client.send(command);
  }

  async deleteFile(key: string, bucket?: string): Promise<void> {
    const command = new DeleteObjectCommand({
      Bucket: bucket || this.defaultBucket,
      Key: key,
    });
    await this.s3Client.send(command);
  }

  async getFile(key: string, bucket?: string): Promise<Buffer> {
    const command = new GetObjectCommand({
      Bucket: bucket || this.defaultBucket,
      Key: key,
    });
    const response = await this.s3Client.send(command);
    const chunks: Uint8Array[] = [];
    if (response.Body) {
      for await (const chunk of response.Body as any) {
        chunks.push(chunk);
      }
    }
    return Buffer.concat(chunks);
  }

  async listFiles(prefix: string, bucket?: string): Promise<any[]> {
    const command = new ListObjectsV2Command({
      Bucket: bucket || this.defaultBucket,
      Prefix: prefix,
    });
    const response = await this.s3Client.send(command);
    return response.Contents || [];
  }

  async copyFile(sourceKey: string, destinationKey: string, bucket?: string): Promise<void> {
    const targetBucket = bucket || this.defaultBucket;
    const command = new CopyObjectCommand({
      Bucket: targetBucket,
      CopySource: `${targetBucket}/${sourceKey}`,
      Key: destinationKey,
    });
    await this.s3Client.send(command);
  }

  async getSignedUrl(key: string, expiresIn: number = 3600, bucket?: string): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: bucket || this.defaultBucket,
      Key: key,
    });
    return await getSignedUrl(this.s3Client, command, { expiresIn });
  }

  async getObjectContentType(key: string, bucket?: string): Promise<string | undefined> {
    try {
      const command = new HeadObjectCommand({
        Bucket: bucket || this.defaultBucket,
        Key: key,
      });
      const response = await this.s3Client.send(command);
      return response.ContentType;
    } catch {
      return undefined;
    }
  }
}
