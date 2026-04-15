import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { CallHistoryDynamoRepository } from './call-history-dynamo.repository';
import { IDynamoDBService } from '../../../../infra/aws/dynamodb/interfaces/dynamodb.interface';
import { CallHistoryEntity } from './call-history-dynamo.repository.interface';

/**
 * CallHistoryDynamoRepository test suite (DynamoDB).
 * Uses mocked IDynamoDBService — no AWS credentials required.
 *
 * Run: npm test call-history-dynamo.repository
 */
function buildCallHistoryEntity(overrides: Partial<CallHistoryEntity> = {}): CallHistoryEntity {
  return {
    accountId: 1,
    meetingId: 'meeting-123',
    recipientId: 2,
    senderName: 'John Doe',
    joinedByRecipient: false,
    audioCall: false,
    date: new Date().toISOString(),
    activeForPatient: true,
    ...overrides,
  };
}

describe('CallHistoryDynamoRepository', () => {
  let repository: CallHistoryDynamoRepository;
  let dynamoDBService: jest.Mocked<IDynamoDBService>;
  let configService: jest.Mocked<ConfigService>;
  let originalAppMode: string | undefined;

  beforeEach(async () => {
    originalAppMode = process.env.APP_MODE;
    process.env.APP_MODE = 'dev2';
    dynamoDBService = {
      putItem: jest.fn(),
      query: jest.fn(),
      queryWithFilter: jest.fn(),
      updateItem: jest.fn(),
      getItem: jest.fn(),
      deleteItem: jest.fn(),
      scan: jest.fn(),
      queryPaginated: jest.fn(),
    } as unknown as jest.Mocked<IDynamoDBService>;
    configService = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as jest.Mocked<ConfigService>;
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CallHistoryDynamoRepository,
        { provide: 'IDynamoDBService', useValue: dynamoDBService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();
    repository = module.get<CallHistoryDynamoRepository>(CallHistoryDynamoRepository);
  });

  afterEach(() => {
    process.env.APP_MODE = originalAppMode;
    jest.clearAllMocks();
  });

  describe('put', () => {
    it('should put call history item to DynamoDB with correct table name', async () => {
      const item = buildCallHistoryEntity();
      dynamoDBService.putItem.mockResolvedValue(undefined);
      await repository.put(item);
      expect(dynamoDBService.putItem).toHaveBeenCalledWith(
        'CallHistory_dev2',
        expect.objectContaining({
          accountId: item.accountId,
          meetingId: item.meetingId,
          recipientId: item.recipientId,
          senderName: item.senderName,
          joinedByRecipient: item.joinedByRecipient,
          audioCall: item.audioCall,
          date: item.date,
          activeForPatient: item.activeForPatient,
        }),
      );
    });
  });

  describe('getByAccountAndMeeting', () => {
    it('should return call history item when found', async () => {
      const mockItem = buildCallHistoryEntity();
      dynamoDBService.query.mockResolvedValue([mockItem as unknown as Record<string, unknown>]);
      const result = await repository.getByAccountAndMeeting(1, 'meeting-123');
      expect(dynamoDBService.query).toHaveBeenCalledWith(
        'CallHistory_dev2',
        'accountId = :aId AND meetingId = :mId',
        { ':aId': 1, ':mId': 'meeting-123' },
      );
      expect(result).toEqual(mockItem);
    });

    it('should return null when not found', async () => {
      dynamoDBService.query.mockResolvedValue([]);
      const result = await repository.getByAccountAndMeeting(1, 'meeting-999');
      expect(result).toBeNull();
    });
  });

  describe('queryByRecipient', () => {
    it('should query using GSI and activeForPatient filter', async () => {
      const activeItems = [
        buildCallHistoryEntity({ activeForPatient: true }),
        buildCallHistoryEntity({ activeForPatient: true }),
      ];
      dynamoDBService.queryWithFilter.mockResolvedValue(activeItems as unknown as Record<string, unknown>[]);
      const result = await repository.queryByRecipient(2);
      expect(dynamoDBService.queryWithFilter).toHaveBeenCalledWith(
        'CallHistory_dev2',
        'recipientId = :rId',
        { ':rId': 2, ':isActive': true },
        {
          indexName: 'recipientId-index',
          filterExpression: 'activeForPatient = :isActive',
        },
      );
      expect(result).toHaveLength(2);
    });

    it('should return empty array when no items found', async () => {
      dynamoDBService.queryWithFilter.mockResolvedValue([]);
      const result = await repository.queryByRecipient(999);
      expect(result).toEqual([]);
    });
  });

  describe('updateJoined', () => {
    it('should update joinedByRecipient flag to true', async () => {
      const existing = buildCallHistoryEntity({ joinedByRecipient: false });
      const updated = buildCallHistoryEntity({ joinedByRecipient: true });
      dynamoDBService.query.mockResolvedValueOnce([existing as unknown as Record<string, unknown>]).mockResolvedValueOnce([updated as unknown as Record<string, unknown>]);
      dynamoDBService.updateItem.mockResolvedValue(undefined);
      const result = await repository.updateJoined(1, 'meeting-123');
      expect(dynamoDBService.updateItem).toHaveBeenCalledWith(
        'CallHistory_dev2',
        { accountId: 1, meetingId: 'meeting-123' },
        'SET #joined = :status',
        { ':status': true },
        { '#joined': 'joinedByRecipient' },
      );
      expect(result.joinedByRecipient).toBe(true);
    });

    it('should throw error when item not found', async () => {
      dynamoDBService.query.mockResolvedValue([]);
      await expect(repository.updateJoined(1, 'meeting-999')).rejects.toThrow(
        'Call history item not found',
      );
    });
  });

  describe('inactivate', () => {
    it('should set activeForPatient to false', async () => {
      const existing = buildCallHistoryEntity({ activeForPatient: true });
      const updated = buildCallHistoryEntity({ activeForPatient: false });
      dynamoDBService.query.mockResolvedValueOnce([existing as unknown as Record<string, unknown>]).mockResolvedValueOnce([updated as unknown as Record<string, unknown>]);
      dynamoDBService.updateItem.mockResolvedValue(undefined);
      const result = await repository.inactivate(1, 'meeting-123');
      expect(dynamoDBService.updateItem).toHaveBeenCalledWith(
        'CallHistory_dev2',
        { accountId: 1, meetingId: 'meeting-123' },
        'SET #active = :status',
        { ':status': false },
        { '#active': 'activeForPatient' },
      );
      expect(result.activeForPatient).toBe(false);
    });

    it('should throw error when item not found', async () => {
      dynamoDBService.query.mockResolvedValue([]);
      await expect(repository.inactivate(1, 'meeting-999')).rejects.toThrow(
        'Call history item not found',
      );
    });
  });
});
