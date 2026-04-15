import { Test, TestingModule } from '@nestjs/testing';
import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { StreamingController } from './streaming.controller';
import { ApiKeyGuard } from '../../../auth/api-key.guard';
import { IStreamingService } from './interfaces/streaming.service.interface';
import { JoinMeetingDto } from './dto/join-meeting.dto';
import { CreateAttendeeDto } from './dto/create-attendee.dto';
import { TranscriptionDto } from './dto/start-transcription.dto';
import { StartMediaCaptureDto } from './dto/start-media-capture.dto';
import { StartScribeJobDto } from './dto/start-scribe-job.dto';
import { RemoveCallHistoryItemDto } from './dto/remove-call-history-item.dto';

/**
 * StreamingController test suite.
 * Tests controller endpoints with mocked service dependencies.
 *
 * Run: npm test streaming.controller
 */
describe('StreamingController', () => {
  let controller: StreamingController;
  let streamingService: jest.Mocked<IStreamingService>;
  let mockResponse: Partial<Response>;

  const mockGuard = { canActivate: () => true };

  const mockMeeting = {
    MeetingId: 'meeting-123',
    MeetingArn: 'arn:aws:chime:us-east-1:123456789012:meeting/meeting-123',
  } as any;

  const mockAttendee = {
    AttendeeId: 'attendee-123',
    ExternalUserId: 'user-123',
  } as any;

  const mockJoinMeetingResponse = {
    meeting: mockMeeting,
    attendee: mockAttendee,
    participantId: 1,
    participantName: 'John Doe',
    appointmentId: 'apt-123',
    recipientId: 2,
    title: 'Test Meeting',
    audioOnly: false,
    isExistingMeeting: false,
  };

  beforeEach(async () => {
    mockResponse = {
      status: jest.fn().mockReturnThis(),
    };

    const mockService: jest.Mocked<IStreamingService> = {
      joinMeeting: jest.fn(),
      createMeeting: jest.fn(),
      getMeeting: jest.fn(),
      deleteMeeting: jest.fn(),
      createAttendee: jest.fn(),
      startTranscription: jest.fn(),
      stopTranscription: jest.fn(),
      startMediaCapture: jest.fn(),
      startScribeJob: jest.fn(),
      getHealthScribeFiles: jest.fn(),
      getScribeJob: jest.fn(),
      getTranscriptionAudio: jest.fn(),
      getIncomingCallHistory: jest.fn(),
      removeCallHistoryItem: jest.fn(),
      analyzeVisit: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [StreamingController],
      providers: [
        { provide: 'IStreamingService', useValue: mockService },
        { provide: ConfigService, useValue: { get: jest.fn() } },
      ],
    })
      .overrideGuard(ApiKeyGuard)
      .useValue(mockGuard)
      .compile();

    controller = module.get<StreamingController>(StreamingController);
    streamingService = module.get('IStreamingService');
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('joinMeeting', () => {
    it('should join existing meeting and return 200', async () => {
      const dto: JoinMeetingDto = {
        title: 'Test Meeting',
        senderId: 1,
        recipientId: 2,
        senderName: 'John Doe',
      };
      streamingService.joinMeeting.mockResolvedValue({ ...mockJoinMeetingResponse, isExistingMeeting: true });
      const result = await controller.joinMeeting(dto, mockResponse as Response);
      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.OK);
      expect(result.code).toBe(200);
    });

    it('should create new meeting and return 201', async () => {
      const dto: JoinMeetingDto = {
        title: 'Test Meeting',
        senderId: 1,
        recipientId: 2,
        senderName: 'John Doe',
      };
      streamingService.joinMeeting.mockResolvedValue({ ...mockJoinMeetingResponse, isExistingMeeting: false });
      const result = await controller.joinMeeting(dto, mockResponse as Response);
      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.CREATED);
      expect(result.code).toBe(201);
    });
  });

  describe('createMeeting', () => {
    it('should create meeting', async () => {
      streamingService.createMeeting.mockResolvedValue(mockMeeting);
      const result = await controller.createMeeting();
      expect(result.code).toBe(201);
      expect(result.data).toEqual(mockMeeting);
    });
  });

  describe('getMeeting', () => {
    it('should get meeting by ID', async () => {
      streamingService.getMeeting.mockResolvedValue(mockMeeting);
      const result = await controller.getMeeting('meeting-123');
      expect(streamingService.getMeeting).toHaveBeenCalledWith('meeting-123');
      expect(result.code).toBe(200);
      expect(result.data).toEqual(mockMeeting);
    });
  });

  describe('deleteMeeting', () => {
    it('should delete meeting', async () => {
      streamingService.deleteMeeting.mockResolvedValue(undefined);
      const result = await controller.deleteMeeting('meeting-123');
      expect(result.code).toBe(200);
    });
  });

  describe('createAttendee', () => {
    it('should create attendee', async () => {
      const dto: CreateAttendeeDto = { meetingId: 'meeting-123', accountId: 1, role: 'patient' };
      streamingService.createAttendee.mockResolvedValue(mockAttendee);
      const result = await controller.createAttendee(dto);
      expect(streamingService.createAttendee).toHaveBeenCalledWith('meeting-123', 1, 'patient');
      expect(result.code).toBe(201);
      expect(result.data).toEqual(mockAttendee);
    });
  });

  describe('startTranscription', () => {
    it('should start transcription', async () => {
      const dto: TranscriptionDto = { meetingId: 'meeting-123' };
      streamingService.startTranscription.mockResolvedValue(undefined);
      const result = await controller.startTranscription(dto);
      expect(result.code).toBe(200);
    });
  });

  describe('stopTranscription', () => {
    it('should stop transcription', async () => {
      const dto: TranscriptionDto = { meetingId: 'meeting-123' };
      streamingService.stopTranscription.mockResolvedValue(undefined);
      const result = await controller.stopTranscription(dto);
      expect(result.code).toBe(200);
    });
  });

  describe('startMediaCapture', () => {
    it('should start media capture', async () => {
      const dto: StartMediaCaptureDto = {
        meetingArn: 'arn:test',
        meetingId: 'meeting-123',
        patientId: 1,
      };
      const mockResult = {
        mediaPipeline: { MediaPipelineArn: 'arn:pipeline' },
        concatenation: { MediaConcatenationPipelineId: 'concat-123' },
      };
      streamingService.startMediaCapture.mockResolvedValue(mockResult);
      const result = await controller.startMediaCapture(dto);
      expect(result.code).toBe(200);
      expect(result.data).toEqual(mockResult);
    });
  });

  describe('startScribeJob', () => {
    it('should start HealthScribe job', async () => {
      const dto: StartScribeJobDto = {
        meetingId: 'meeting-123',
        mediaPipelineId: 'pipeline-123',
        patientId: 1,
      };
      const mockResult = { MedicalScribeJobStatus: 'IN_PROGRESS' };
      streamingService.startScribeJob.mockResolvedValue(mockResult);
      const result = await controller.startScribeJob(dto);
      expect(result.code).toBe(200);
      expect(result.data).toEqual(mockResult);
    });
  });

  describe('getHealthScribeFiles', () => {
    it('should get HealthScribe files', async () => {
      const mockData = {
        ClinicalDocument: [{ SectionName: 'CHIEF_COMPLAINT', Summaries: [] }],
        Transcript: [{ time: '0:30', speaker: 'Patient', text: 'I have a headache' }],
        Audio: 'https://s3-presigned-url.com/audio.mp4',
      };
      streamingService.getHealthScribeFiles.mockResolvedValue(mockData as any);
      const result = await controller.getHealthScribeFiles('meeting-123', 1);
      expect(result.code).toBe(200);
      expect(result.data).toEqual(mockData);
    });
  });

  describe('getScribeJob', () => {
    it('should get HealthScribe job status', async () => {
      const mockResult = { MedicalScribeJobStatus: 'COMPLETED' };
      streamingService.getScribeJob.mockResolvedValue(mockResult);
      const result = await controller.getScribeJob('meeting-123', 1);
      expect(result.code).toBe(200);
      expect(result.data).toEqual(mockResult);
    });
  });

  describe('getTranscriptionAudio', () => {
    it('should get transcription audio URL', async () => {
      streamingService.getTranscriptionAudio.mockResolvedValue('https://audio.com/file.mp4');
      const result = await controller.getTranscriptionAudio('meeting-123', 1);
      expect(result.code).toBe(200);
      expect(result.data).toBe('https://audio.com/file.mp4');
    });
  });

  describe('getIncomingCallHistory', () => {
    it('should get incoming call history', async () => {
      const mockHistory = [
        {
          accountId: 1,
          meetingId: 'meeting-123',
          recipientId: 2,
          senderName: 'John Doe',
          joinedByRecipient: true,
          audioCall: false,
          date: '2024-01-15T10:00:00Z',
          activeForPatient: true,
        },
      ];
      streamingService.getIncomingCallHistory.mockResolvedValue(mockHistory);
      const result = await controller.getIncomingCallHistory(1);
      expect(result.code).toBe(200);
      expect(result.data).toEqual(mockHistory);
    });
  });

  describe('removeCallHistoryItem', () => {
    it('should remove call history item', async () => {
      const dto: RemoveCallHistoryItemDto = { accountId: 1, meetingId: 'meeting-123' };
      const mockResult = { accountId: 1, meetingId: 'meeting-123', activeForPatient: false };
      streamingService.removeCallHistoryItem.mockResolvedValue(mockResult as any);
      const result = await controller.removeCallHistoryItem(dto);
      expect(result.code).toBe(200);
      expect(result.data).toEqual(mockResult);
    });
  });
});
