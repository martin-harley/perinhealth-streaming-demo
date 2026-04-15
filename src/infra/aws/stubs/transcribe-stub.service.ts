import { Injectable } from '@nestjs/common';
import { ITranscribeService } from '../transcribe/interfaces/transcribe.interface';

/**
 * In-memory stub for ITranscribeService.
 * startMedicalTranscriptionJob returns IN_PROGRESS immediately.
 * getMedicalTranscriptionJob returns COMPLETED so the demo shows a full result.
 */
@Injectable()
export class TranscribeStubService implements ITranscribeService {
  async startMedicalTranscriptionJob(params: {
    meetingId: string;
    mediaPipelineId: string;
    patientId: number;
    audioFileUri?: string;
  }): Promise<any> {
    const jobName = `patient_${params.patientId}_meeting_${params.meetingId}_healthscribe`;
    return {
      MedicalScribeJob: {
        MedicalScribeJobName: jobName,
        MedicalScribeJobStatus: 'IN_PROGRESS',
        StartTime: new Date().toISOString(),
        Media: { MediaFileUri: params.audioFileUri ?? 's3://demo-bucket/demo-audio.mp4' },
      },
    };
  }

  async getMedicalTranscriptionJob(meetingId: string, patientId: number): Promise<any> {
    const jobName = `patient_${patientId}_meeting_${meetingId}_healthscribe`;
    return {
      MedicalScribeJob: {
        MedicalScribeJobName: jobName,
        MedicalScribeJobStatus: 'COMPLETED',
        StartTime: new Date(Date.now() - 120_000).toISOString(),
        CompletionTime: new Date().toISOString(),
        MedicalScribeOutput: {
          TranscriptFileUri: `s3://demo-healthscribe-bucket/${jobName}/transcript.json`,
          ClinicalDocumentUri: `s3://demo-healthscribe-bucket/${jobName}/summary.json`,
        },
      },
    };
  }
}
