import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { StreamingService } from './streaming.service';
import { IChimeService } from '../../../infra/aws/chime/interfaces/chime.interface';
import { IChimeMediaPipelineService } from '../../../infra/aws/chime/interfaces/chime.interface';
import { ITranscribeService } from '../../../infra/aws/transcribe/interfaces/transcribe.interface';
import { IS3Service } from '../../../infra/aws/s3/interfaces/s3.interface';
import { IAppointmentService } from '../appointment/interfaces/appointment.service.interface';
import { ICallHistoryDynamoRepository } from './repositories/call-history-dynamo.repository.interface';
import { StreamingWebsocketHandler } from './controllers/streaming-websocket.handler';

/**
 * StreamingService test suite.
 * Uses mocked dependencies — no AWS credentials required.
 *
 * Run: npm test streaming.service
 */
describe('StreamingService', () => {
  let service: StreamingService;
  let chimeService: jest.Mocked<IChimeService>;
  let chimeMediaPipelineService: jest.Mocked<IChimeMediaPipelineService>;
  let transcribeService: jest.Mocked<ITranscribeService>;
  let s3Service: jest.Mocked<IS3Service>;
  let appointmentService: jest.Mocked<IAppointmentService>;
  let callHistoryRepository: jest.Mocked<ICallHistoryDynamoRepository>;
  let streamingWebsocketHandler: { addMeetingToQueue: jest.Mock };
  let configService: jest.Mocked<ConfigService>;

  beforeEach(async () => {
    chimeService = {
      createMeeting: jest.fn(),
      createAttendee: jest.fn(),
      getMeeting: jest.fn(),
      deleteMeeting: jest.fn(),
      startTranscription: jest.fn(),
      stopTranscription: jest.fn(),
    } as unknown as jest.Mocked<IChimeService>;
    chimeMediaPipelineService = {
      startMediaCapture: jest.fn(),
      getMediaCapture: jest.fn(),
      startMediaConcatenation: jest.fn(),
      stopMediaCapture: jest.fn(),
    } as unknown as jest.Mocked<IChimeMediaPipelineService>;
    transcribeService = {
      startMedicalTranscriptionJob: jest.fn(),
      getMedicalTranscriptionJob: jest.fn(),
    } as unknown as jest.Mocked<ITranscribeService>;
    s3Service = {
      getFile: jest.fn(),
      listFiles: jest.fn(),
      getSignedUrl: jest.fn(),
    } as unknown as jest.Mocked<IS3Service>;
    appointmentService = {
      setAppointmentActive: jest.fn(),
      getAppointmentById: jest.fn(),
    } as unknown as jest.Mocked<IAppointmentService>;
    callHistoryRepository = {
      put: jest.fn(),
      getByAccountAndMeeting: jest.fn(),
      queryByRecipient: jest.fn(),
      updateJoined: jest.fn(),
      inactivate: jest.fn(),
    } as unknown as jest.Mocked<ICallHistoryDynamoRepository>;
    configService = {
      get: jest.fn().mockReturnValue({
        s3: {
          buckets: {
            attachments: 'test-attachments-bucket',
            healthscribe: 'test-healthscribe-bucket',
          },
        },
      }),
    } as unknown as jest.Mocked<ConfigService>;
    streamingWebsocketHandler = {
      addMeetingToQueue: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StreamingService,
        { provide: 'IChimeService', useValue: chimeService },
        { provide: 'IChimeMediaPipelineService', useValue: chimeMediaPipelineService },
        { provide: 'ITranscribeService', useValue: transcribeService },
        { provide: 'IS3Service', useValue: s3Service },
        { provide: 'IAppointmentService', useValue: appointmentService },
        { provide: 'ICallHistoryDynamoRepository', useValue: callHistoryRepository },
        { provide: 'IClinicalAnalysisService', useValue: { analyzeVisit: jest.fn() } },
        {
          provide: StreamingWebsocketHandler,
          useValue: streamingWebsocketHandler as unknown as StreamingWebsocketHandler,
        },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();
    service = module.get<StreamingService>(StreamingService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('joinMeeting', () => {
    it('should create new meeting and attendee when meetingId not provided', async () => {
      const params = {
        title: 'Test Meeting',
        senderId: 1,
        recipientId: 2,
        senderName: 'John Doe',
      };
      const mockMeeting = { MeetingId: 'meeting-123', MeetingArn: 'arn:test' };
      const mockAttendee = { AttendeeId: 'attendee-123' };
      chimeService.createMeeting.mockResolvedValue(mockMeeting as any);
      chimeService.createAttendee.mockResolvedValue(mockAttendee as any);
      callHistoryRepository.getByAccountAndMeeting.mockResolvedValue(null);
      callHistoryRepository.put.mockResolvedValue(undefined);
      const result = await service.joinMeeting(params);
      expect(chimeService.createMeeting).toHaveBeenCalled();
      expect(chimeService.createAttendee).toHaveBeenCalled();
      expect(callHistoryRepository.put).toHaveBeenCalled();
      expect(streamingWebsocketHandler.addMeetingToQueue).toHaveBeenCalledWith(
        2,
        expect.any(Object),
      );
      expect(result.meeting).toEqual(mockMeeting);
      expect(result.attendee).toEqual(mockAttendee);
    });

    it('should use existing meeting when meetingId provided', async () => {
      const params = {
        title: 'Test Meeting',
        senderId: 1,
        recipientId: 2,
        senderName: 'John Doe',
        meetingId: 'existing-meeting-123',
      };
      const mockMeeting = { MeetingId: 'existing-meeting-123', MeetingArn: 'arn:test' };
      const mockAttendee = { AttendeeId: 'attendee-123' };
      chimeService.getMeeting.mockResolvedValue(mockMeeting as any);
      chimeService.createAttendee.mockResolvedValue(mockAttendee as any);
      callHistoryRepository.getByAccountAndMeeting.mockResolvedValue(null);
      callHistoryRepository.put.mockResolvedValue(undefined);
      const result = await service.joinMeeting(params);
      expect(chimeService.getMeeting).toHaveBeenCalledWith('existing-meeting-123');
      expect(chimeService.createMeeting).not.toHaveBeenCalled();
      expect(result.meeting).toEqual(mockMeeting);
    });

    it('should set appointment active when appointmentId provided and new meeting created', async () => {
      const params = {
        title: 'Test Meeting',
        appointmentId: 'apt-123',
        senderId: 1,
        recipientId: 2,
        senderName: 'John Doe',
      };
      const mockMeeting = { MeetingId: 'meeting-123', MeetingArn: 'arn:test' };
      const mockAttendee = { AttendeeId: 'attendee-123' };
      chimeService.createMeeting.mockResolvedValue(mockMeeting as any);
      chimeService.createAttendee.mockResolvedValue(mockAttendee as any);
      appointmentService.setAppointmentActive.mockResolvedValue({} as any);
      callHistoryRepository.getByAccountAndMeeting.mockResolvedValue(null);
      callHistoryRepository.put.mockResolvedValue(undefined);
      await service.joinMeeting(params);
      expect(appointmentService.setAppointmentActive).toHaveBeenCalledWith(
        'apt-123',
        'meeting-123',
      );
    });

    it('should throw error when senderId missing', async () => {
      await expect(
        service.joinMeeting({
          title: 'Test',
          senderId: 0,
          recipientId: 2,
          senderName: 'John',
        }),
      ).rejects.toThrow('Invalid parameters');
    });
  });

  describe('startMediaCapture', () => {
    it('should start media capture and concatenation', async () => {
      const params = {
        meetingArn: 'arn:test',
        meetingId: 'meeting-123',
        patientId: 1,
      };
      const mockPipeline = { MediaPipelineArn: 'arn:pipeline' };
      const mockConcatenation = { MediaConcatenationPipelineId: 'concat-123' };
      chimeMediaPipelineService.startMediaCapture.mockResolvedValue(mockPipeline as any);
      chimeMediaPipelineService.startMediaConcatenation.mockResolvedValue(mockConcatenation as any);
      const result = await service.startMediaCapture(params);
      expect(chimeMediaPipelineService.startMediaCapture).toHaveBeenCalledWith(params);
      expect(chimeMediaPipelineService.startMediaConcatenation).toHaveBeenCalledWith(
        'arn:pipeline',
        'meeting-123',
        1,
      );
      expect(result).toEqual({ mediaPipeline: mockPipeline, concatenation: mockConcatenation });
    });
  });

  describe('getTranscriptionAudio', () => {
    it('should return presigned URL for latest audio file', async () => {
      const files = [
        { Key: 'file1.mp4', LastModified: new Date('2024-01-01') },
        { Key: 'file2.mp4', LastModified: new Date('2024-01-02') },
      ];
      s3Service.listFiles.mockResolvedValue(files);
      s3Service.getSignedUrl.mockResolvedValue('https://presigned-url.com/file2.mp4');
      const result = await service.getTranscriptionAudio('meeting-123', 1);
      expect(s3Service.listFiles).toHaveBeenCalledWith(
        'notes/concatenations/patient_1_meeting_meeting-123',
        'test-attachments-bucket',
      );
      expect(s3Service.getSignedUrl).toHaveBeenCalledWith(
        'file2.mp4',
        3600,
        'test-attachments-bucket',
      );
      expect(result).toBe('https://presigned-url.com/file2.mp4');
    });

    it('should throw error when no audio files found', async () => {
      s3Service.listFiles.mockResolvedValue([]);
      await expect(service.getTranscriptionAudio('meeting-123', 1)).rejects.toThrow(
        'No audio files found',
      );
    });
  });

  describe('getHealthScribeFiles', () => {
    it('should fetch and parse HealthScribe files from S3', async () => {
      const transcriptContent = JSON.stringify({
        Conversation: {
          TranscriptSegments: [
            {
              SegmentId: 'seg-1',
              BeginAudioTime: 0,
              Content: 'Hello',
              ParticipantDetails: { ParticipantRole: 'CLINICIAN_0' },
            },
          ],
        },
      });
      const summaryContent = JSON.stringify({
        ClinicalDocumentation: {
          Sections: [
            {
              SectionName: 'CHIEF_COMPLAINT',
              Summary: [
                {
                  SummarizedSegment: 'Test summary',
                  EvidenceLinks: [{ SegmentId: 'seg-1' }],
                },
              ],
            },
          ],
        },
      });
      s3Service.getFile
        .mockResolvedValueOnce(Buffer.from(transcriptContent))
        .mockResolvedValueOnce(Buffer.from(summaryContent));
      s3Service.listFiles.mockResolvedValue([{ Key: 'file.mp4', LastModified: new Date() }]);
      s3Service.getSignedUrl.mockResolvedValue('https://audio-url.com');
      const result = await service.getHealthScribeFiles('meeting-123', 1);
      expect(result.ClinicalDocument).toBeDefined();
      expect(result.Transcript).toBeDefined();
      expect(result.Audio).toBe('https://audio-url.com');
      expect(result.Transcript[0].speaker).toBe('Clinician');
    });
  });

  describe('getIncomingCallHistory', () => {
    it('should return sorted call history newest first', async () => {
      const items = [
        { date: '2024-01-01T00:00:00Z', accountId: 1, meetingId: 'm1' },
        { date: '2024-01-02T00:00:00Z', accountId: 1, meetingId: 'm2' },
      ];
      callHistoryRepository.queryByRecipient.mockResolvedValue(items as any);
      callHistoryRepository.updateJoined.mockImplementation((accountId, meetingId) =>
        Promise.resolve(
          (items.find((i) => i.accountId === accountId && i.meetingId === meetingId) ??
            items[0]) as any,
        ),
      );
      const result = await service.getIncomingCallHistory(2);
      expect(result).toHaveLength(2);
      expect(result[0].date).toBe('2024-01-02T00:00:00Z');
    });
  });
});
