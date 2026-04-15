import { Module } from '@nestjs/common';
import { ClaudeAnalysisStubService } from './claude-analysis-stub.service';

/**
 * Drop-in replacement for ClaudeModule when APP_MODE=demo.
 * Returns pre-baked billing codes and documentation gaps without an API key.
 */
@Module({
  providers: [
    ClaudeAnalysisStubService,
    { provide: 'IClinicalAnalysisService', useClass: ClaudeAnalysisStubService },
  ],
  exports: ['IClinicalAnalysisService'],
})
export class ClaudeStubModule {}
