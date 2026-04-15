import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import {
  IClinicalAnalysisService,
  ClinicalAnalysisInput,
  ClinicalAnalysisResult,
} from './interfaces/claude-analysis.interface';

const SYSTEM_PROMPT = `You are a medical billing and clinical documentation specialist with expertise in ICD-10 coding, CPT procedure codes, and clinical documentation standards for obstetrics and gynecology.

Your job is to analyze a structured clinical visit record (transcript + clinical document) and return a JSON object with exactly this shape:

{
  "BillingCodes": [
    {
      "code": "string — ICD-10 or CPT code",
      "type": "ICD-10" | "CPT",
      "description": "string — plain English description of the code",
      "confidence": "high" | "medium" | "low",
      "evidenceTime": "string timestamp or null",
      "evidenceSummary": "string — one sentence explaining why this code applies"
    }
  ],
  "DocumentationGaps": [
    "string — each gap is one sentence describing what is missing or ambiguous"
  ],
  "FlaggedStatements": [
    {
      "statement": "string — the exact statement from the transcript",
      "time": "string — MM:SS timestamp",
      "flag": "string — one sentence explaining the clinical or documentation concern",
      "severity": "info" | "warning" | "critical"
    }
  ]
}

Rules:
- Return ONLY the JSON object. No markdown, no explanation, no code fences.
- ICD-10 codes should reflect the primary diagnosis and any secondary diagnoses documented.
- CPT codes should reflect the visit type and any procedures ordered.
- DocumentationGaps should flag anything that could cause a claim denial or audit risk.
- FlaggedStatements should highlight safety-relevant statements (e.g. red-flag symptoms mentioned, medication orders without dosage).
- Confidence is "high" when explicitly documented, "medium" when implied, "low" when inferred.`;

/**
 * Real Claude API implementation of IClinicalAnalysisService.
 * Calls claude-haiku-4-5-20251001 for cost efficiency on high-volume visit analysis.
 * Falls back to Haiku if Sonnet quota is exceeded.
 */
@Injectable()
export class ClaudeAnalysisService implements IClinicalAnalysisService {
  private readonly logger = new Logger(ClaudeAnalysisService.name);
  private readonly client: Anthropic;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('claude.apiKey');
    if (!apiKey) {
      throw new Error('Missing ANTHROPIC_API_KEY — required for clinical analysis service');
    }
    this.client = new Anthropic({ apiKey });
  }

  async analyzeVisit(input: ClinicalAnalysisInput): Promise<ClinicalAnalysisResult> {
    const userMessage = `Analyze this clinical visit and return the structured JSON as instructed.

CLINICAL DOCUMENT:
${JSON.stringify(input.clinicalDocument, null, 2)}

TRANSCRIPT:
${JSON.stringify(input.transcript, null, 2)}`;

    this.logger.log('Sending clinical visit to Claude for analysis...');

    let response: Awaited<ReturnType<typeof this.client.messages.create>>;
    try {
      response = await this.client.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 2048,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userMessage }],
      });
    } catch (err: any) {
      this.logger.error(`Claude API request failed: ${err?.message ?? err}`);
      throw new Error(`Claude API error: ${err?.message ?? 'unknown error'}`);
    }

    if (!response.content.length) {
      throw new Error('Claude API returned an empty response');
    }

    const content = response.content[0];
    if (content.type !== 'text') {
      throw new Error(`Unexpected Claude response type: ${content.type}`);
    }

    // Strip markdown code fences if Claude wraps the JSON despite instructions
    const raw = content.text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

    try {
      const result = JSON.parse(raw) as ClinicalAnalysisResult;
      this.logger.log(
        `Analysis complete — ${result.BillingCodes.length} codes, ${result.DocumentationGaps.length} gaps, ${result.FlaggedStatements.length} flags`,
      );
      return result;
    } catch {
      this.logger.error(`Failed to parse Claude response as JSON: ${raw}`);
      throw new Error('Claude returned malformed JSON — retry or check prompt');
    }
  }
}
