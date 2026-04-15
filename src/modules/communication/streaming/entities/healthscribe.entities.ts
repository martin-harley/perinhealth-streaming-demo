/**
 * Typed shapes for parsed HealthScribe transcript and clinical document output.
 */

export interface TranscriptSegment {
  time: string;
  speaker: 'Clinician' | 'Patient';
  text: string;
}

export interface LinkedTranscriptSegment {
  content: string;
  time: string;
}

export interface ClinicalSummary {
  summary: string;
  linkedSegments: LinkedTranscriptSegment[];
}

export interface ClinicalSection {
  SectionName: string;
  Summaries: ClinicalSummary[];
}
