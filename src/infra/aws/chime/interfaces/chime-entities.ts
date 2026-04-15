/**
 * Typed shapes for AWS Chime SDK meeting and attendee responses.
 * These mirror the relevant fields returned by the Chime SDK;
 * the stubs return the same shape in demo mode.
 */

export interface ChimeMediaPlacement {
  AudioHostUrl: string;
  SignalingUrl: string;
  TurnControlUrl: string;
  AudioFallbackUrl?: string;
  ScreenDataUrl?: string;
  ScreenSharingUrl?: string;
  ScreenViewingUrl?: string;
  EventIngestionUrl?: string;
}

export interface ChimeMeeting {
  MeetingId: string;
  MeetingArn: string;
  ExternalMeetingId: string;
  MediaRegion: string;
  MediaPlacement: ChimeMediaPlacement;
}

export interface ChimeAttendee {
  AttendeeId: string;
  ExternalUserId: string;
  JoinToken: string;
}

export interface ChimeMediaPipeline {
  MediaPipelineId: string;
  MediaPipelineArn: string;
  SourceArn: string;
  Status: string;
  SinkArn?: string;
}

export interface ChimeMediaConcatenation {
  MediaConcatenationPipelineId: string;
  MediaPipelineArn: string;
  Status: string;
  SinkArn?: string;
}
