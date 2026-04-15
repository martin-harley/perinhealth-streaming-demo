import {
  ChimeAttendee,
  ChimeMediaConcatenation,
  ChimeMediaPipeline,
  ChimeMeeting,
} from './chime-entities';

export interface IChimeService {
  createMeeting(externalMeetingId?: string): Promise<ChimeMeeting>;
  createAttendee(meetingId: string, externalUserId: string): Promise<ChimeAttendee>;
  getMeeting(meetingId: string): Promise<ChimeMeeting>;
  deleteMeeting(meetingId: string): Promise<void>;
  startTranscription(meetingId: string): Promise<void>;
  stopTranscription(meetingId: string): Promise<void>;
}

export interface IChimeMediaPipelineService {
  startMediaCapture(params: {
    meetingArn: string;
    meetingId: string;
    patientId: number;
  }): Promise<ChimeMediaPipeline>;
  getMediaCapture(mediaPipelineId: string): Promise<ChimeMediaPipeline>;
  startMediaConcatenation(
    mediaPipelineArn: string,
    meetingId: string,
    patientId: number,
  ): Promise<ChimeMediaConcatenation>;
  stopMediaCapture(mediaPipelineId: string): Promise<void>;
}
