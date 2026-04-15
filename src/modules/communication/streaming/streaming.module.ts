import { Module } from '@nestjs/common';
import { AwsModule } from '../../../infra/aws/aws.module';
import { AwsStubModule } from '../../../infra/aws/stubs/aws-stub.module';
import { ClaudeModule } from '../../../infra/claude/claude.module';
import { ClaudeStubModule } from '../../../infra/claude/stubs/claude-stub.module';
import { WebSocketModule } from '../../../infra/websocket/websocket.module';
import { AppointmentStubModule } from '../appointment/appointment-stub.module';
import { StreamingController } from './streaming.controller';
import { StreamingService } from './streaming.service';
import { CallHistoryDynamoRepository } from './repositories/call-history-dynamo.repository';
import { StreamingWebsocketHandler } from './controllers/streaming-websocket.handler';

const isDemoMode = process.env.APP_MODE === 'demo';

/**
 * NestJS module for Streaming (Chime meetings, media capture, HealthScribe).
 *
 * Dependencies:
 *   AwsModule / AwsStubModule     — IChimeService, IChimeMediaPipelineService, ITranscribeService,
 *                                   IS3Service, IDynamoDBService
 *   ClaudeModule / ClaudeStubModule — IClinicalAnalysisService
 *   WebSocketModule               — IWebSocketSender, WebSocketService
 *   AppointmentStubModule         — IAppointmentService (stub — no DB required for demo)
 */
@Module({
  imports: [
    isDemoMode ? AwsStubModule : AwsModule,
    isDemoMode ? ClaudeStubModule : ClaudeModule,
    WebSocketModule,
    AppointmentStubModule,
  ],
  controllers: [StreamingController],
  providers: [
    {
      provide: 'ICallHistoryDynamoRepository',
      useClass: CallHistoryDynamoRepository,
    },
    {
      provide: 'IStreamingService',
      useClass: StreamingService,
    },
    StreamingWebsocketHandler,
  ],
  exports: ['IStreamingService'],
})
export class StreamingModule {}
