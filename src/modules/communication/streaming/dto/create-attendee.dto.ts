import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNumber } from 'class-validator';

/**
 * Create attendee request DTO.
 */
export class CreateAttendeeDto {
  @ApiProperty({
    description: 'Meeting ID — copy MeetingId from POST /meeting/join response',
    example: 'replace-with-meeting-id',
  })
  @IsString()
  meetingId: string;

  @ApiProperty({ description: 'Account ID of the participant joining', example: 202 })
  @IsNumber()
  accountId: number;

  @ApiProperty({ description: 'Role of the participant', example: 'patient', enum: ['patient', 'provider'] })
  @IsString()
  role: string;
}
