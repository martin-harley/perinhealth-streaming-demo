import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ChimeSDKMediaPipelinesClient,
  CreateMediaCapturePipelineCommand,
  GetMediaCapturePipelineCommand,
  CreateMediaConcatenationPipelineCommand,
  DeleteMediaCapturePipelineCommand,
  type ChimeSDKMediaPipelinesClientConfig,
} from '@aws-sdk/client-chime-sdk-media-pipelines';
import { IChimeMediaPipelineService } from './interfaces/chime.interface';

/**
 * Manages Chime media pipeline operations for recording and post-processing
 * meeting audio artifacts into S3.
 */
@Injectable()
export class ChimeMediaPipelineService implements IChimeMediaPipelineService {
  private readonly chimeMediaPipelineClient: ChimeSDKMediaPipelinesClient;
  private readonly bucketArn: string;

  constructor(private readonly configService: ConfigService) {
    const awsConfig = this.configService.get<{
      region: string;
      credentials: { accessKeyId: string; secretAccessKey: string };
      s3: { buckets: { attachments: string } };
    }>('aws');
    if (!awsConfig) {
      throw new Error('AWS configuration is missing');
    }
    const backendAccessKey = process.env.AWS_PERINHEALTH_BACKEND_USER_ACCESS_ACCESS_KEY_ID || '';
    const backendSecretKey =
      process.env.AWS_PERINHEALTH_BACKEND_USER_ACCESS_SECRET_ACCESS_KEY || '';
    if (!backendAccessKey || !backendSecretKey) {
      throw new Error(
        'Missing required Chime credentials: AWS_PERINHEALTH_BACKEND_USER_ACCESS_ACCESS_KEY_ID and AWS_PERINHEALTH_BACKEND_USER_ACCESS_SECRET_ACCESS_KEY',
      );
    }
    const config: ChimeSDKMediaPipelinesClientConfig = {
      region: awsConfig.region,
      credentials: {
        accessKeyId: backendAccessKey,
        secretAccessKey: backendSecretKey,
      },
    };
    this.chimeMediaPipelineClient = new ChimeSDKMediaPipelinesClient(config);
    this.bucketArn = `arn:aws:s3:::${awsConfig.s3.buckets.attachments}`;
  }

  /**
   * Starts a media capture pipeline for a meeting and stores audio artifacts
   * under a patient/meeting-scoped S3 path.
   */
  async startMediaCapture(params: {
    meetingArn: string;
    meetingId: string;
    patientId: number;
  }): Promise<any> {
    const command = new CreateMediaCapturePipelineCommand({
      SourceType: 'ChimeSdkMeeting',
      SourceArn: params.meetingArn,
      SinkType: 'S3Bucket',
      SinkArn: `${this.bucketArn}/notes/${params.patientId}/meeting/${params.meetingId}`,
      ChimeSdkMeetingConfiguration: {
        ArtifactsConfiguration: {
          Audio: { MuxType: 'AudioOnly' },
          Video: { State: 'Disabled' },
          Content: { State: 'Disabled' },
        },
      },
    });
    const response = await this.chimeMediaPipelineClient.send(command);
    return response.MediaCapturePipeline;
  }

  /** Retrieves details for an existing media capture pipeline. */
  async getMediaCapture(mediaPipelineId: string): Promise<any> {
    const command = new GetMediaCapturePipelineCommand({ MediaPipelineId: mediaPipelineId });
    const response = await this.chimeMediaPipelineClient.send(command);
    return response.MediaCapturePipeline;
  }

  /**
   * Starts media concatenation to produce a finalized output object from a
   * previously captured pipeline.
   */
  async startMediaConcatenation(
    mediaPipelineArn: string,
    meetingId: string,
    patientId: number,
  ): Promise<any> {
    const command = new CreateMediaConcatenationPipelineCommand({
      Sources: [
        {
          Type: 'MediaCapturePipeline',
          MediaCapturePipelineSourceConfiguration: {
            MediaPipelineArn: mediaPipelineArn,
            ChimeSdkMeetingConfiguration: {
              ArtifactsConfiguration: {
                Audio: { State: 'Enabled' },
                Video: { State: 'Disabled' },
                Content: { State: 'Disabled' },
                DataChannel: { State: 'Disabled' },
                TranscriptionMessages: { State: 'Disabled' },
                MeetingEvents: { State: 'Disabled' },
                CompositedVideo: { State: 'Disabled' },
              },
            },
          },
        },
      ],
      Sinks: [
        {
          Type: 'S3Bucket',
          S3BucketSinkConfiguration: {
            Destination: `${this.bucketArn}/notes/concatenations/patient_${patientId}_meeting_${meetingId}/`,
          },
        },
      ],
    });
    const response = await this.chimeMediaPipelineClient.send(command);
    return response.MediaConcatenationPipeline;
  }

  /** Stops and deletes an active media capture pipeline. */
  async stopMediaCapture(mediaPipelineId: string): Promise<void> {
    const command = new DeleteMediaCapturePipelineCommand({ MediaPipelineId: mediaPipelineId });
    await this.chimeMediaPipelineClient.send(command);
  }
}
