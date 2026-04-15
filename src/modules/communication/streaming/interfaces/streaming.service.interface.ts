import { ChimeAttendee, ChimeMeeting } from '../../../../infra/aws/chime/interfaces/chime-entities';
import { CallHistoryEntity } from '../repositories/call-history-dynamo.repository.interface';
import { ClinicalSection, TranscriptSegment } from '../entities/healthscribe.entities';

export interface JoinMeetingParams {
  title: string;
  appointmentId?: string;
  senderId: number;
  recipientId: number;
  recipientName?: string;
  senderName: string;
  meetingId?: string;
  audioOnly?: boolean;
}

export interface MeetingJoinResponse {
  meeting: ChimeMeeting;
  attendee: ChimeAttendee;
  participantId: number;
  participantName: string;
  appointmentId?: string;
  recipientId: number;
  title: string;
  audioOnly?: boolean;
  isExistingMeeting?: boolean;
}

export interface StartMediaCaptureParams {
  meetingArn: string;
  meetingId: string;
  patientId: number;
}

export interface StartScribeJobParams {
  meetingId: string;
  mediaPipelineId: string;
  patientId: number;
}

export interface HealthScribeFilesResponse {
  ClinicalDocument: ClinicalSection[];
  Transcript: TranscriptSegment[];
  Audio: string;
}

export interface RemoveCallHistoryItemParams {
  accountId: number;
  meetingId: string;
}

export interface IStreamingService {
  joinMeeting(params: JoinMeetingParams): Promise<MeetingJoinResponse>;
  createMeeting(): Promise<ChimeMeeting>;
  getMeeting(meetingId: string): Promise<ChimeMeeting>;
  deleteMeeting(meetingId: string): Promise<void>;
  createAttendee(meetingId: string, accountId: number, role: string): Promise<ChimeAttendee>;
  startTranscription(meetingId: string): Promise<void>;
  stopTranscription(meetingId: string): Promise<void>;
  startMediaCapture(params: StartMediaCaptureParams): Promise<{ mediaPipeline: unknown; concatenation: unknown }>;
  startScribeJob(params: StartScribeJobParams): Promise<unknown>;
  getScribeJob(meetingId: string, patientId: number): Promise<unknown>;
  getHealthScribeFiles(meetingId: string, patientId: number): Promise<HealthScribeFilesResponse>;
  getTranscriptionAudio(meetingId: string, patientId: number): Promise<string>;
  getIncomingCallHistory(accountId: number): Promise<CallHistoryEntity[]>;
  removeCallHistoryItem(params: RemoveCallHistoryItemParams): Promise<CallHistoryEntity>;
  analyzeVisit(meetingId: string, patientId: number): Promise<unknown>;
}
