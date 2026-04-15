/**
 * Input to the Claude clinical analysis layer.
 * Comes directly from the HealthScribe pipeline output.
 */
export interface ClinicalAnalysisInput {
  clinicalDocument: ClinicalSection[];
  transcript: TranscriptSegment[];
}

export interface ClinicalSection {
  SectionName: string;
  Summaries: Array<{
    summary: string;
    linkedSegments: Array<{ content: string; time: string }>;
  }>;
}

export interface TranscriptSegment {
  time: string;
  speaker: string;
  text: string;
}

/**
 * Structured output from the Claude clinical analysis layer.
 */
export interface ClinicalAnalysisResult {
  BillingCodes: BillingCode[];
  DocumentationGaps: string[];
  FlaggedStatements: FlaggedStatement[];
}

export interface BillingCode {
  code: string;
  type: 'ICD-10' | 'CPT';
  description: string;
  confidence: 'high' | 'medium' | 'low';
  evidenceTime: string | null;
  evidenceSummary: string;
}

export interface FlaggedStatement {
  statement: string;
  time: string;
  flag: string;
  severity: 'info' | 'warning' | 'critical';
}

/**
 * Interface token: IClinicalAnalysisService
 */
export interface IClinicalAnalysisService {
  analyzeVisit(input: ClinicalAnalysisInput): Promise<ClinicalAnalysisResult>;
}
