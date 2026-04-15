import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

/**
 * Start/stop transcription request DTO.
 */
export class TranscriptionDto {
  @ApiProperty({
    description: 'Meeting ID — copy MeetingId from POST /meeting/join response',
    example: 'replace-with-meeting-id',
  })
  @IsString()
  meetingId: string;
}
