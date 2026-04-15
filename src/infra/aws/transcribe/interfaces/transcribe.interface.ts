/**
 * Interface for Transcribe service operations.
 */
export interface ITranscribeService {
  startMedicalTranscriptionJob(params: {
    meetingId: string;
    mediaPipelineId: string;
    patientId: number;
    audioFileUri?: string;
  }): Promise<any>;
  getMedicalTranscriptionJob(meetingId: string, patientId: number): Promise<any>;
}
