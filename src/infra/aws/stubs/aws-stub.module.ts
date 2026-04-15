import { Module } from '@nestjs/common';
import { ChimeStubService, ChimeMediaPipelineStubService } from './chime-stub.service';
import { TranscribeStubService } from './transcribe-stub.service';
import { S3StubService } from './s3-stub.service';
import { DynamoDBStubService } from './dynamodb-stub.service';

/**
 * Drop-in replacement for AwsModule when APP_MODE=demo.
 * Provides all five AWS interface tokens backed by in-memory stubs.
 * No AWS credentials required — the full pipeline runs end-to-end locally.
 */
@Module({
  providers: [
    ChimeStubService,
    ChimeMediaPipelineStubService,
    TranscribeStubService,
    S3StubService,
    DynamoDBStubService,
    { provide: 'IChimeService', useClass: ChimeStubService },
    { provide: 'IChimeMediaPipelineService', useClass: ChimeMediaPipelineStubService },
    { provide: 'ITranscribeService', useClass: TranscribeStubService },
    { provide: 'IS3Service', useClass: S3StubService },
    { provide: 'IDynamoDBService', useClass: DynamoDBStubService },
  ],
  exports: [
    'IChimeService',
    'IChimeMediaPipelineService',
    'ITranscribeService',
    'IS3Service',
    'IDynamoDBService',
  ],
})
export class AwsStubModule {}
