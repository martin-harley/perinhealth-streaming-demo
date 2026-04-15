import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ClaudeAnalysisService } from './claude-analysis.service';

/**
 * Claude module — provides IClinicalAnalysisService backed by the real Anthropic API.
 * Requires ANTHROPIC_API_KEY in environment.
 */
@Module({
  imports: [ConfigModule],
  providers: [
    ClaudeAnalysisService,
    { provide: 'IClinicalAnalysisService', useClass: ClaudeAnalysisService },
  ],
  exports: ['IClinicalAnalysisService'],
})
export class ClaudeModule {}
