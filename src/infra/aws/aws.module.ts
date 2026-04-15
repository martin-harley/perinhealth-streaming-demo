import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { S3Service } from './s3/s3.service';
import { DynamoDBService } from './dynamodb/dynamodb.service';
import { ChimeService } from './chime/chime.service';
import { ChimeMediaPipelineService } from './chime/chime-media-pipeline.service';
import { TranscribeService } from './transcribe/transcribe.service';

/**
 * AWS module that provides the four services used by the streaming pipeline:
 * Chime (meetings + media pipelines), Transcribe (HealthScribe), S3, DynamoDB.
 */
@Module({
  imports: [ConfigModule],
  providers: [
    S3Service,
    DynamoDBService,
    ChimeService,
    ChimeMediaPipelineService,
    TranscribeService,
    { provide: 'IS3Service', useClass: S3Service },
    { provide: 'IDynamoDBService', useClass: DynamoDBService },
    { provide: 'IChimeService', useClass: ChimeService },
    { provide: 'IChimeMediaPipelineService', useClass: ChimeMediaPipelineService },
    { provide: 'ITranscribeService', useClass: TranscribeService },
  ],
  exports: [
    S3Service,
    DynamoDBService,
    ChimeService,
    ChimeMediaPipelineService,
    TranscribeService,
    'IS3Service',
    'IDynamoDBService',
    'IChimeService',
    'IChimeMediaPipelineService',
    'ITranscribeService',
  ],
})
export class AwsModule {}
