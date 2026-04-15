import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNumber, IsOptional, IsBoolean } from 'class-validator';

/**
 * Join meeting request DTO.
 */
export class JoinMeetingDto {
  @ApiProperty({ description: 'Meeting title', example: 'Appointment - Dr. Martinez' })
  @IsString()
  title: string;

  @ApiPropertyOptional({ description: 'Appointment ID', example: 'apt-001' })
  @IsString()
  @IsOptional()
  appointmentId?: string;

  @ApiProperty({ description: 'Sender account ID', example: 101 })
  @IsNumber()
  senderId: number;

  @ApiProperty({ description: 'Recipient account ID', example: 202 })
  @IsNumber()
  recipientId: number;

  @ApiPropertyOptional({ description: 'Recipient name', example: 'Jane Smith' })
  @IsString()
  @IsOptional()
  recipientName?: string;

  @ApiProperty({ description: 'Sender name', example: 'Dr. Martinez' })
  @IsString()
  senderName: string;

  @ApiPropertyOptional({ description: 'Existing meeting ID (omit to create a new meeting)', example: '' })
  @IsString()
  @IsOptional()
  meetingId?: string;

  @ApiPropertyOptional({ description: 'Audio only call (no video)', example: false })
  @IsBoolean()
  @IsOptional()
  audioOnly?: boolean;
}
