import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { IChimeService, IChimeMediaPipelineService } from '../chime/interfaces/chime.interface';
import {
  ChimeAttendee,
  ChimeMediaConcatenation,
  ChimeMediaPipeline,
  ChimeMeeting,
} from '../chime/interfaces/chime-entities';

/**
 * In-memory stub for IChimeService.
 * Used in APP_MODE=demo so the full pipeline runs without AWS credentials.
 */
@Injectable()
export class ChimeStubService implements IChimeService {
  private readonly meetings = new Map<string, ChimeMeeting>();

  async createMeeting(externalMeetingId?: string): Promise<ChimeMeeting> {
    const meetingId = randomUUID();
    const meeting: ChimeMeeting = {
      MeetingId: meetingId,
      MeetingArn: `arn:aws:chime:us-east-1:123456789012:meeting/${meetingId}`,
      ExternalMeetingId: externalMeetingId ?? meetingId,
      MediaRegion: 'us-east-1',
      MediaPlacement: {
        AudioHostUrl: `demo-audio.chime.aws/${meetingId}`,
        SignalingUrl: `demo-signal.chime.aws/${meetingId}`,
        TurnControlUrl: `demo-turn.chime.aws/${meetingId}`,
      },
    };
    this.meetings.set(meetingId, meeting);
    return meeting;
  }

  async getMeeting(meetingId: string): Promise<ChimeMeeting> {
    const meeting = this.meetings.get(meetingId);
    if (!meeting) {
      const err = new Error(`Meeting ${meetingId} not found`) as Error & {
        name: string;
        $metadata: { httpStatusCode: number };
      };
      err.name = 'NotFoundException';
      err.$metadata = { httpStatusCode: 404 };
      throw err;
    }
    return meeting;
  }

  async deleteMeeting(meetingId: string): Promise<void> {
    this.meetings.delete(meetingId);
  }

  async createAttendee(_meetingId: string, externalUserId: string): Promise<ChimeAttendee> {
    return {
      AttendeeId: randomUUID(),
      ExternalUserId: externalUserId,
      JoinToken: `demo-join-token-${randomUUID().substring(0, 8)}`,
    };
  }

  async startTranscription(_meetingId: string): Promise<void> {
    // no-op in demo mode
  }

  async stopTranscription(_meetingId: string): Promise<void> {
    // no-op in demo mode
  }
}

/**
 * In-memory stub for IChimeMediaPipelineService.
 */
@Injectable()
export class ChimeMediaPipelineStubService implements IChimeMediaPipelineService {
  async startMediaCapture(params: {
    meetingArn: string;
    meetingId: string;
    patientId: number;
  }): Promise<ChimeMediaPipeline> {
    const pipelineId = randomUUID();
    return {
      MediaPipelineId: pipelineId,
      MediaPipelineArn: `arn:aws:chime:us-east-1:123456789012:media-pipeline/${pipelineId}`,
      SourceArn: params.meetingArn,
      Status: 'Initializing',
      SinkArn: `arn:aws:s3:::demo-attachments-bucket/notes/${params.patientId}/meeting/${params.meetingId}/`,
    };
  }

  async getMediaCapture(mediaPipelineId: string): Promise<ChimeMediaPipeline> {
    return {
      MediaPipelineId: mediaPipelineId,
      MediaPipelineArn: `arn:aws:chime:us-east-1:123456789012:media-pipeline/${mediaPipelineId}`,
      SourceArn: '',
      Status: 'InProgress',
    };
  }

  async startMediaConcatenation(
    mediaPipelineArn: string,
    meetingId: string,
    patientId: number,
  ): Promise<ChimeMediaConcatenation> {
    const concatId = randomUUID();
    return {
      MediaConcatenationPipelineId: concatId,
      MediaPipelineArn: mediaPipelineArn,
      Status: 'Initializing',
      SinkArn: `arn:aws:s3:::demo-attachments-bucket/notes/concatenations/patient_${patientId}_meeting_${meetingId}/`,
    };
  }

  async stopMediaCapture(_mediaPipelineId: string): Promise<void> {
    // no-op in demo mode
  }
}
