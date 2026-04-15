import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNumber } from 'class-validator';

/**
 * Remove call history item request DTO.
 */
export class RemoveCallHistoryItemDto {
  @ApiProperty({ description: 'Account ID of the call initiator', example: 101 })
  @IsNumber()
  accountId: number;

  @ApiProperty({
    description: 'Meeting ID — copy MeetingId from POST /meeting/join response',
    example: 'replace-with-meeting-id',
  })
  @IsString()
  meetingId: string;
}
