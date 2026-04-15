import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IDynamoDBService, DynamoItem } from '../../../../infra/aws/dynamodb/interfaces/dynamodb.interface';
import {
  ICallHistoryDynamoRepository,
  CallHistoryEntity,
} from './call-history-dynamo.repository.interface';

const RECIPIENT_ID_INDEX = 'recipientId-index';

@Injectable()
export class CallHistoryDynamoRepository implements ICallHistoryDynamoRepository {
  constructor(
    @Inject('IDynamoDBService') private readonly dynamoDBService: IDynamoDBService,
    private readonly configService: ConfigService,
  ) {}

  private getTableName(): string {
    return (
      this.configService.get<string>('aws.dynamodb.tables.callHistory') ??
      `CallHistory_${process.env.APP_MODE || 'demo'}`
    );
  }

  async put(item: CallHistoryEntity): Promise<void> {
    const tableName = this.getTableName();
    await this.dynamoDBService.putItem(tableName, item as unknown as DynamoItem);
  }

  async getByAccountAndMeeting(
    accountId: number,
    meetingId: string,
  ): Promise<CallHistoryEntity | null> {
    const tableName = this.getTableName();
    const items = await this.dynamoDBService.query(
      tableName,
      'accountId = :aId AND meetingId = :mId',
      { ':aId': accountId, ':mId': meetingId },
    );
    return items.length > 0 ? this.toEntity(items[0]) : null;
  }

  async queryByRecipient(recipientId: number): Promise<CallHistoryEntity[]> {
    const tableName = this.getTableName();
    const items = await this.dynamoDBService.queryWithFilter(
      tableName,
      'recipientId = :rId',
      { ':rId': recipientId, ':isActive': true },
      {
        indexName: RECIPIENT_ID_INDEX,
        filterExpression: 'activeForPatient = :isActive',
      },
    );
    return items.map((item) => this.toEntity(item));
  }

  async updateJoined(accountId: number, meetingId: string): Promise<CallHistoryEntity> {
    const existing = await this.getByAccountAndMeeting(accountId, meetingId);
    if (!existing) {
      throw new Error(
        `Call history item not found for accountId=${accountId} meetingId=${meetingId}`,
      );
    }
    const tableName = this.getTableName();
    await this.dynamoDBService.updateItem(
      tableName,
      { accountId, meetingId },
      'SET #joined = :status',
      { ':status': true },
      { '#joined': 'joinedByRecipient' },
    );
    const updated = await this.getByAccountAndMeeting(accountId, meetingId);
    if (!updated) throw new Error('Call history item not found after update');
    return updated;
  }

  async inactivate(accountId: number, meetingId: string): Promise<CallHistoryEntity> {
    const existing = await this.getByAccountAndMeeting(accountId, meetingId);
    if (!existing) {
      throw new Error(
        `Call history item not found for accountId=${accountId} meetingId=${meetingId}`,
      );
    }
    const tableName = this.getTableName();
    await this.dynamoDBService.updateItem(
      tableName,
      { accountId, meetingId },
      'SET #active = :status',
      { ':status': false },
      { '#active': 'activeForPatient' },
    );
    const updated = await this.getByAccountAndMeeting(accountId, meetingId);
    if (!updated) throw new Error('Call history item not found after update');
    return updated;
  }

  private toEntity(item: DynamoItem): CallHistoryEntity {
    return {
      accountId: item.accountId as number,
      meetingId: item.meetingId as string,
      recipientId: item.recipientId as number,
      senderName: item.senderName as string,
      joinedByRecipient: item.joinedByRecipient as boolean,
      audioCall: item.audioCall as boolean,
      date: item.date as string,
      activeForPatient: item.activeForPatient as boolean,
    };
  }
}
