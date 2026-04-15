import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { configuration } from './config/configuration';
import { AwsModule } from './infra/aws/aws.module';
import { AwsStubModule } from './infra/aws/stubs/aws-stub.module';
import { WebSocketModule } from './infra/websocket/websocket.module';
import { StreamingModule } from './modules/communication/streaming/streaming.module';
import { ClaudeModule } from './infra/claude/claude.module';
import { ClaudeStubModule } from './infra/claude/stubs/claude-stub.module';

const isDemoMode = process.env.APP_MODE === 'demo';

/**
 * Root application module.
 *
 * APP_MODE=demo  → AwsStubModule (in-memory stubs, no AWS credentials needed)
 * APP_MODE=*     → AwsModule     (real AWS SDK clients)
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    isDemoMode ? AwsStubModule : AwsModule,
    isDemoMode ? ClaudeStubModule : ClaudeModule,
    WebSocketModule,
    StreamingModule,
  ],
})
export class AppModule {}
