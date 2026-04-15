/**
 * Call history item entity.
 */
export interface CallHistoryEntity {
  accountId: number;
  meetingId: string;
  recipientId: number;
  senderName: string;
  joinedByRecipient: boolean;
  audioCall: boolean;
  date: string;
  activeForPatient: boolean;
}

/**
 * Repository interface for Call History data access (DynamoDB CallHistory table).
 */
export interface ICallHistoryDynamoRepository {
  put(item: CallHistoryEntity): Promise<void>;
  getByAccountAndMeeting(accountId: number, meetingId: string): Promise<CallHistoryEntity | null>;
  queryByRecipient(recipientId: number): Promise<CallHistoryEntity[]>;
  updateJoined(accountId: number, meetingId: string): Promise<CallHistoryEntity>;
  inactivate(accountId: number, meetingId: string): Promise<CallHistoryEntity>;
}
