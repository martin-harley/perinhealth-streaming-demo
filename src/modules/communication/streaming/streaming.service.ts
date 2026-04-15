import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { IChimeService } from '../../../infra/aws/chime/interfaces/chime.interface';
import { IChimeMediaPipelineService } from '../../../infra/aws/chime/interfaces/chime.interface';
import { ITranscribeService } from '../../../infra/aws/transcribe/interfaces/transcribe.interface';
import { IS3Service } from '../../../infra/aws/s3/interfaces/s3.interface';
import { S3NotFoundError } from '../../../infra/aws/s3/interfaces/s3-entities';
import { IAppointmentService } from '../appointment/interfaces/appointment.service.interface';

import { IClinicalAnalysisService } from '../../../infra/claude/interfaces/claude-analysis.interface';
import {
  IStreamingService,
  JoinMeetingParams,
  MeetingJoinResponse,
  StartMediaCaptureParams,
  StartScribeJobParams,
  HealthScribeFilesResponse,
  RemoveCallHistoryItemParams,
} from './interfaces/streaming.service.interface';
import { ICallHistoryDynamoRepository, CallHistoryEntity } from './repositories/call-history-dynamo.repository.interface';
import { StreamingWebsocketHandler } from './controllers/streaming-websocket.handler';
import { ChimeAttendee, ChimeMeeting } from '../../../infra/aws/chime/interfaces/chime-entities';
import { ClinicalSection, TranscriptSegment } from './entities/healthscribe.entities';

@Injectable()
export class StreamingService implements IStreamingService {
  private readonly logger = new Logger(StreamingService.name);
  private readonly attachmentsBucket: string;

  constructor(
    @Inject('IChimeService') private readonly chimeService: IChimeService,
    @Inject('IChimeMediaPipelineService')
    private readonly chimeMediaPipelineService: IChimeMediaPipelineService,
    @Inject('ITranscribeService') private readonly transcribeService: ITranscribeService,
    @Inject('IS3Service') private readonly s3Service: IS3Service,
    @Inject('IAppointmentService') private readonly appointmentService: IAppointmentService,
    @Inject('ICallHistoryDynamoRepository')
    private readonly callHistoryRepository: ICallHistoryDynamoRepository,
    @Inject('IClinicalAnalysisService')
    private readonly clinicalAnalysisService: IClinicalAnalysisService,
    private readonly streamingWebsocketHandler: StreamingWebsocketHandler,
    private readonly configService: ConfigService,
  ) {
    const awsConfig = this.configService.get<{
      s3: { buckets: { attachments: string; healthscribe: string } };
    }>('aws');
    if (!awsConfig) {
      throw new Error('AWS configuration is missing');
    }
    this.attachmentsBucket = awsConfig.s3.buckets.attachments;
  }

  async joinMeeting(params: JoinMeetingParams): Promise<MeetingJoinResponse> {
    if (!params.senderId || !params.senderName || !params.recipientId) {
      throw new Error('Invalid parameters. Please provide senderId, senderName and recipientId');
    }

    let meeting: ChimeMeeting | null = params.meetingId
      ? await this.tryGetMeeting(params.meetingId)
      : null;
    let isExistingMeeting = !!meeting;

    if (!meeting && params.appointmentId) {
      const appointmentMeetingId = await this.getAppointmentMeetingId(params.appointmentId);
      if (appointmentMeetingId) {
        meeting = await this.tryGetMeeting(appointmentMeetingId);
        isExistingMeeting = !!meeting;
      }
    }

    if (!meeting) {
      meeting = await this.chimeService.createMeeting(params.title.substring(0, 64));
      if (params.appointmentId) {
        await this.appointmentService.setAppointmentActive(params.appointmentId, meeting.MeetingId);
      }
    }

    try {
      const existing = await this.callHistoryRepository.getByAccountAndMeeting(
        params.senderId,
        meeting.MeetingId,
      );
      if (!existing) {
        const historyItem: CallHistoryEntity = {
          accountId: params.senderId,
          meetingId: meeting.MeetingId,
          recipientId: params.recipientId,
          senderName: params.senderName,
          joinedByRecipient: false,
          audioCall: params.audioOnly || false,
          date: new Date().toISOString(),
          activeForPatient: true,
        };
        await this.callHistoryRepository.put(historyItem);
      }
    } catch (err) {
      this.logger.error(`Could not add call to call history: ${err}`);
    }

    const externalUserId = `${randomUUID().substring(0, 8)}_${params.senderName}`.substring(0, 64);
    const attendee: ChimeAttendee = await this.chimeService.createAttendee(
      meeting.MeetingId,
      externalUserId,
    );

    const meetingData = {
      type: 'meetingJoined',
      meeting,
      attendee,
      participantId: params.senderId,
      participantName: params.senderName,
      appointmentId: params.appointmentId,
      recipientId: params.recipientId,
      title: params.title,
      audioOnly: params.audioOnly,
    };
    // Notify the other party. Provider joins → patient receives meetingJoined (incoming call UI).
    // Patient joins → provider receives meetingJoined (start billing timer).
    // participantId indicates WHO joined.
    this.streamingWebsocketHandler.addMeetingToQueue(params.recipientId, meetingData);

    return {
      meeting,
      attendee,
      participantId: params.senderId,
      participantName: params.senderName,
      appointmentId: params.appointmentId,
      recipientId: params.recipientId,
      title: params.title,
      audioOnly: params.audioOnly,
      isExistingMeeting,
    };
  }

  async createMeeting(): Promise<ChimeMeeting> {
    return this.chimeService.createMeeting();
  }

  async getMeeting(meetingId: string): Promise<ChimeMeeting> {
    return this.chimeService.getMeeting(meetingId);
  }

  async deleteMeeting(meetingId: string): Promise<void> {
    await this.chimeService.deleteMeeting(meetingId);
  }

  async createAttendee(meetingId: string, accountId: number, role: string): Promise<ChimeAttendee> {
    const externalUserId = `${role}-${accountId}`;
    return this.chimeService.createAttendee(meetingId, externalUserId);
  }

  async startTranscription(meetingId: string): Promise<void> {
    await this.chimeService.startTranscription(meetingId);
  }

  async stopTranscription(meetingId: string): Promise<void> {
    await this.chimeService.stopTranscription(meetingId);
  }

  async startMediaCapture(
    params: StartMediaCaptureParams,
  ): Promise<{ mediaPipeline: unknown; concatenation: unknown }> {
    const mediaPipeline = await this.chimeMediaPipelineService.startMediaCapture({
      meetingArn: params.meetingArn,
      meetingId: params.meetingId,
      patientId: params.patientId,
    });
    const concatenation = await this.chimeMediaPipelineService.startMediaConcatenation(
      mediaPipeline.MediaPipelineArn,
      params.meetingId,
      params.patientId,
    );
    return { mediaPipeline, concatenation };
  }

  async startScribeJob(params: StartScribeJobParams): Promise<unknown> {
    const folderPath = `notes/concatenations/patient_${params.patientId}_meeting_${params.meetingId}`;
    const audioSubfolderPath = `${folderPath}/audio`;
    let audioFileKey: string | null = null;

    try {
      const files = await this.s3Service.listFiles(audioSubfolderPath, this.attachmentsBucket);
      const audioFile = files.find((f) => f.Key?.endsWith('.mp4'));
      if (audioFile?.Key) {
        audioFileKey = audioFile.Key;
      }

      if (!audioFileKey) {
        const allFiles = await this.s3Service.listFiles(folderPath, this.attachmentsBucket);
        const fallbackFile = allFiles.find((f) => f.Key?.endsWith('.mp4'));
        if (fallbackFile?.Key) {
          audioFileKey = fallbackFile.Key;
        }
      }

      if (!audioFileKey) {
        this.logger.warn(
          `No audio file found in concatenation folder for meeting ${params.meetingId}, patient ${params.patientId}. Using expected path.`,
        );
        audioFileKey = `${audioSubfolderPath}/${params.mediaPipelineId}.mp4`;
      }
    } catch (err) {
      this.logger.warn(
        `Error listing files for concatenation folder: ${err}. Using expected path.`,
      );
      audioFileKey = `${audioSubfolderPath}/${params.mediaPipelineId}.mp4`;
    }

    const s3Uri = `s3://${this.attachmentsBucket}/${audioFileKey}`;
    this.logger.log(`Starting HealthScribe job with audio file: ${s3Uri}`);
    return this.transcribeService.startMedicalTranscriptionJob({
      meetingId: params.meetingId,
      mediaPipelineId: params.mediaPipelineId,
      patientId: params.patientId,
      audioFileUri: s3Uri,
    });
  }

  async getScribeJob(meetingId: string, patientId: number): Promise<unknown> {
    return this.transcribeService.getMedicalTranscriptionJob(meetingId, patientId);
  }

  async getHealthScribeFiles(
    meetingId: string,
    patientId: number,
  ): Promise<HealthScribeFilesResponse> {
    try {
      const transcriptKey = `notes/${patientId}/meeting/${meetingId}/healthscribe/transcript.json`;
      const summaryKey = `notes/${patientId}/meeting/${meetingId}/healthscribe/summary.json`;
      // Transcript/summary are copied here by the healthScribeTranscriptionFileMover Lambda
      // after the HealthScribe job completes (s3:ObjectCreated on the healthscribe bucket).
      const transcriptBuffer = await this.s3Service.getFile(transcriptKey, this.attachmentsBucket);
      const summaryBuffer = await this.s3Service.getFile(summaryKey, this.attachmentsBucket);

      const formattedTranscriptFile = JSON.parse(transcriptBuffer.toString('utf-8'));
      const formattedClinicalDocument = JSON.parse(summaryBuffer.toString('utf-8'));

      const transcriptSegments = this.parseTranscript(
        formattedTranscriptFile.Conversation.TranscriptSegments,
      );
      const clinicalSections = this.linkClinicalToTranscript(
        formattedClinicalDocument.ClinicalDocumentation.Sections,
        formattedTranscriptFile.Conversation.TranscriptSegments,
      );

      let audioUrl = '';
      try {
        audioUrl = await this.getTranscriptionAudio(meetingId, patientId);
      } catch (audioErr) {
        if (audioErr instanceof NotFoundException) {
          this.logger.warn(
            `Audio file not available for meeting ${meetingId}, patient ${patientId}`,
          );
        } else {
          throw audioErr;
        }
      }

      return {
        ClinicalDocument: clinicalSections,
        Transcript: transcriptSegments,
        Audio: audioUrl,
      };
    } catch (err) {
      // IS3Service implementations throw S3NotFoundError for missing keys.
      if (err instanceof S3NotFoundError || err instanceof NotFoundException) {
        this.logger.warn(
          `HealthScribe files not ready for meeting ${meetingId}, patient ${patientId}`,
        );
        throw new NotFoundException('The requested files are not ready yet.');
      }
      this.logger.error(`Error fetching medical transcription files: ${err}`);
      throw err;
    }
  }

  async getTranscriptionAudio(meetingId: string, patientId: number): Promise<string> {
    const folderPath = `notes/concatenations/patient_${patientId}_meeting_${meetingId}`;
    const files = await this.s3Service.listFiles(folderPath, this.attachmentsBucket);

    if (!files || files.length === 0) {
      throw new NotFoundException('No audio files found in the specified folder.');
    }

    const latestFile = files.reduce((prev, current) => {
      const prevTime = prev.LastModified ? new Date(prev.LastModified).getTime() : 0;
      const currentTime = current.LastModified ? new Date(current.LastModified).getTime() : 0;
      return prevTime > currentTime ? prev : current;
    });

    if (!latestFile.Key) {
      throw new NotFoundException('Latest file has no key');
    }

    return this.s3Service.getSignedUrl(latestFile.Key, 3600, this.attachmentsBucket);
  }

  async getIncomingCallHistory(accountId: number): Promise<CallHistoryEntity[]> {
    const items = await this.callHistoryRepository.queryByRecipient(accountId);
    const updatedItems = await Promise.all(
      items.map(async (item) => {
        try {
          return await this.callHistoryRepository.updateJoined(item.accountId, item.meetingId);
        } catch (err) {
          this.logger.warn(
            `Could not update joinedByRecipient for accountId=${item.accountId} meetingId=${item.meetingId}: ${err}`,
          );
          return item;
        }
      }),
    );
    return updatedItems.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  async removeCallHistoryItem(params: RemoveCallHistoryItemParams): Promise<CallHistoryEntity> {
    return this.callHistoryRepository.inactivate(params.accountId, params.meetingId);
  }

  async analyzeVisit(meetingId: string, patientId: number): Promise<unknown> {
    const { ClinicalDocument, Transcript } = await this.getHealthScribeFiles(meetingId, patientId);
    return this.clinicalAnalysisService.analyzeVisit({
      clinicalDocument: ClinicalDocument,
      transcript: Transcript,
    });
  }

  private parseTranscript(transcriptItems: Record<string, unknown>[]): TranscriptSegment[] {
    return transcriptItems.map((item) => {
      const details = item.ParticipantDetails as { ParticipantRole: string };
      return {
        time: this.timeToMinAndSec(item.BeginAudioTime as number),
        speaker: details.ParticipantRole === 'CLINICIAN_0' ? 'Clinician' : 'Patient',
        text: item.Content as string,
      };
    });
  }

  private linkClinicalToTranscript(
    sections: Record<string, unknown>[],
    transcriptSegments: Record<string, unknown>[],
  ): ClinicalSection[] {
    return sections.map((section) => {
      const summaries = (section.Summary as Record<string, unknown>[]).map((summary) => {
        const linkedSegments = (summary.EvidenceLinks as { SegmentId: string }[])
          .map((link) => {
            const seg = transcriptSegments.find((s) => s.SegmentId === link.SegmentId);
            return seg
              ? {
                  content: seg.Content as string,
                  time: this.timeToMinAndSec(seg.BeginAudioTime as number),
                }
              : null;
          })
          .filter((s): s is NonNullable<typeof s> => s !== null);
        return { summary: summary.SummarizedSegment as string, linkedSegments };
      });
      return { SectionName: section.SectionName as string, Summaries: summaries };
    });
  }

  private timeToMinAndSec(time: number): string {
    return `${Math.floor(time / 60)}:${Math.floor(time % 60).toString().padStart(2, '0')}`;
  }

  private async tryGetMeeting(meetingId: string): Promise<ChimeMeeting | null> {
    try {
      return await this.chimeService.getMeeting(meetingId);
    } catch (err: unknown) {
      const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
      const isNotFound = e?.name === 'NotFoundException' || e?.$metadata?.httpStatusCode === 404;
      if (isNotFound) {
        this.logger.warn(`Meeting ${meetingId} not found (may have expired)`);
      } else {
        this.logger.error(`Error getting meeting ${meetingId}: ${err}`);
      }
      return null;
    }
  }

  private async getAppointmentMeetingId(appointmentId: string): Promise<string | undefined> {
    try {
      const appointment = await this.appointmentService.getAppointmentById(appointmentId);
      return appointment.meetingId;
    } catch (err) {
      this.logger.warn(`Could not fetch appointment ${appointmentId} to check meetingId: ${err}`);
      return undefined;
    }
  }
}
