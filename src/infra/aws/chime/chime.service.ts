import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ChimeSDKMeetingsClient,
  CreateMeetingCommand,
  CreateAttendeeCommand,
  GetMeetingCommand,
  DeleteMeetingCommand,
  StartMeetingTranscriptionCommand,
  StopMeetingTranscriptionCommand,
  type ChimeSDKMeetingsClientConfig,
} from '@aws-sdk/client-chime-sdk-meetings';
import { IChimeService } from './interfaces/chime.interface';
import { randomUUID } from 'crypto';

/**
 * Provides meeting lifecycle and transcription operations through
 * the AWS Chime SDK Meetings API.
 *
 * This service is the single integration point used by application
 * code when creating/joining/deleting meetings and controlling
 * meeting transcription.
 */
@Injectable()
export class ChimeService implements IChimeService {
  private readonly chimeClient: ChimeSDKMeetingsClient;

  constructor(private readonly configService: ConfigService) {
    const awsConfig = this.configService.get<{
      region: string;
      credentials: { accessKeyId: string; secretAccessKey: string };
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
    const config: ChimeSDKMeetingsClientConfig = {
      region: awsConfig.region,
      credentials: {
        accessKeyId: backendAccessKey,
        secretAccessKey: backendSecretKey,
      },
    };
    this.chimeClient = new ChimeSDKMeetingsClient(config);
  }

  /** Creates a Chime meeting and returns the created meeting payload. */
  async createMeeting(externalMeetingId?: string): Promise<any> {
    const command = new CreateMeetingCommand({
      ClientRequestToken: randomUUID(),
      MediaRegion: 'us-east-1',
      ExternalMeetingId: externalMeetingId || randomUUID(),
    });
    const response = await this.chimeClient.send(command);
    return response.Meeting;
  }

  /**
   * Creates a meeting attendee with send/receive permissions for
   * audio, video, and content streams.
   */
  async createAttendee(meetingId: string, externalUserId: string): Promise<any> {
    const command = new CreateAttendeeCommand({
      MeetingId: meetingId,
      ExternalUserId: externalUserId,
      Capabilities: {
        Audio: 'SendReceive',
        Video: 'SendReceive',
        Content: 'SendReceive',
      },
    });
    const response = await this.chimeClient.send(command);
    return response.Attendee;
  }

  /** Retrieves meeting details for a meeting ID. */
  async getMeeting(meetingId: string): Promise<any> {
    const command = new GetMeetingCommand({ MeetingId: meetingId });
    const response = await this.chimeClient.send(command);
    return response.Meeting;
  }

  /** Deletes a meeting and ends the active meeting session. */
  async deleteMeeting(meetingId: string): Promise<void> {
    const command = new DeleteMeetingCommand({ MeetingId: meetingId });
    await this.chimeClient.send(command);
  }

  /** Starts medical transcription for a meeting using AWS Transcribe Medical. */
  async startTranscription(meetingId: string): Promise<void> {
    const command = new StartMeetingTranscriptionCommand({
      MeetingId: meetingId,
      TranscriptionConfiguration: {
        EngineTranscribeMedicalSettings: {
          LanguageCode: 'en-US',
          Region: 'us-east-1',
          Specialty: 'PRIMARYCARE',
          Type: 'CONVERSATION',
          ContentIdentificationType: 'PHI',
        },
      },
    });
    await this.chimeClient.send(command);
  }

  /** Stops transcription for a meeting. */
  async stopTranscription(meetingId: string): Promise<void> {
    const command = new StopMeetingTranscriptionCommand({ MeetingId: meetingId });
    await this.chimeClient.send(command);
  }
}
