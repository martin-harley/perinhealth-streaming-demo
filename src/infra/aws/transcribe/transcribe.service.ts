import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  TranscribeClient,
  StartMedicalScribeJobCommand,
  GetMedicalScribeJobCommand,
  type TranscribeClientConfig,
} from '@aws-sdk/client-transcribe';
import { ITranscribeService } from './interfaces/transcribe.interface';

/**
 * Transcribe service implementation for AWS HealthScribe operations.
 */
@Injectable()
export class TranscribeService implements ITranscribeService {
  private readonly transcribeClient: TranscribeClient;
  private readonly healthscribeBucket: string;
  private readonly attachmentsBucket: string;
  private readonly dataAccessRoleArn: string;

  constructor(private readonly configService: ConfigService) {
    const awsConfig = this.configService.get<{
      region: string;
      credentials: { accessKeyId: string; secretAccessKey: string };
      s3: { buckets: { healthscribe: string; attachments: string } };
    }>('aws');
    if (!awsConfig) {
      throw new Error('AWS configuration is missing');
    }
    const config: TranscribeClientConfig = {
      region: awsConfig.region,
      credentials: awsConfig.credentials,
    };
    this.transcribeClient = new TranscribeClient(config);
    this.healthscribeBucket = awsConfig.s3.buckets.healthscribe;
    this.attachmentsBucket = awsConfig.s3.buckets.attachments;
    this.dataAccessRoleArn =
      process.env.AWS_S3_ACCESS_ROLE_ARN || 'arn:aws:iam::ACCOUNT_ID:role/TranscribeS3AccessRole';
  }

  /**
   * Starts a HealthScribe medical transcription job.
   * Job name: patient_{patientId}_meeting_{meetingId}_healthscribe
   * Output is written to the healthscribe S3 bucket.
   * @param params - { meetingId, mediaPipelineId, patientId, audioFileUri? }
   * @returns Promise<any>
   */
  async startMedicalTranscriptionJob(params: {
    meetingId: string;
    mediaPipelineId: string;
    patientId: number;
    audioFileUri?: string;
  }): Promise<any> {
    const mediaFileUri =
      params.audioFileUri ||
      `s3://${this.attachmentsBucket}/notes/concatenations/patient_${params.patientId}_meeting_${params.meetingId}/audio/${params.mediaPipelineId}.mp4`;
    const command = new StartMedicalScribeJobCommand({
      MedicalScribeJobName: `patient_${params.patientId}_meeting_${params.meetingId}_healthscribe`,
      Media: { MediaFileUri: mediaFileUri },
      OutputBucketName: this.healthscribeBucket,
      DataAccessRoleArn: this.dataAccessRoleArn,
      Settings: {
        ShowSpeakerLabels: true,
        MaxSpeakerLabels: 2,
      },
    });
    const response = await this.transcribeClient.send(command);
    return response.MedicalScribeJob;
  }

  /**
   * Gets HealthScribe job status by meetingId and patientId.
   * @param meetingId - string
   * @param patientId - number
   * @returns Promise<any>
   */
  async getMedicalTranscriptionJob(meetingId: string, patientId: number): Promise<any> {
    const command = new GetMedicalScribeJobCommand({
      MedicalScribeJobName: `patient_${patientId}_meeting_${meetingId}_healthscribe`,
    });
    const response = await this.transcribeClient.send(command);
    return response.MedicalScribeJob;
  }
}
