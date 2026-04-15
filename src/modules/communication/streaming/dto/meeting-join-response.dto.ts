import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SuccessMessageResponseDto } from './success-response.dto';

/**
 * Meeting join response data.
 */
export class MeetingJoinResponseDataDto {
  @ApiProperty({ description: 'Meeting object' })
  meeting: any;

  @ApiProperty({ description: 'Attendee object' })
  attendee: any;

  @ApiPropertyOptional({ description: 'Participant ID' })
  participantId?: number;

  @ApiPropertyOptional({ description: 'Participant name' })
  participantName?: string;

  @ApiPropertyOptional({ description: 'Appointment ID' })
  appointmentId?: string;

  @ApiPropertyOptional({ description: 'Recipient ID' })
  recipientId?: number;

  @ApiPropertyOptional({ description: 'Title' })
  title?: string;

  @ApiPropertyOptional({ description: 'Audio only' })
  audioOnly?: boolean;
}

/**
 * Meeting join response DTO.
 */
export class MeetingJoinResponseDto extends SuccessMessageResponseDto {
  @ApiProperty({ type: MeetingJoinResponseDataDto, description: 'Meeting join data' })
  data: MeetingJoinResponseDataDto;
}
