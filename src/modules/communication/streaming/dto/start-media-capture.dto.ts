import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNumber } from 'class-validator';

/**
 * Start media capture request DTO.
 */
export class StartMediaCaptureDto {
  @ApiProperty({
    description: 'Meeting ARN — copy MeetingArn from POST /meeting/join response',
    example: 'arn:aws:chime:us-east-1:123456789012:meeting/replace-with-meeting-arn',
  })
  @IsString()
  meetingArn: string;

  @ApiProperty({
    description: 'Meeting ID — copy MeetingId from POST /meeting/join response',
    example: 'replace-with-meeting-id',
  })
  @IsString()
  meetingId: string;

  @ApiProperty({ description: 'Patient account ID', example: 202 })
  @IsNumber()
  patientId: number;
}
