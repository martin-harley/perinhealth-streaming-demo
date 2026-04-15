import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNumber } from 'class-validator';

/**
 * Start HealthScribe job request DTO.
 */
export class StartScribeJobDto {
  @ApiProperty({
    description: 'Meeting ID — copy MeetingId from POST /meeting/join response',
    example: 'replace-with-meeting-id',
  })
  @IsString()
  meetingId: string;

  @ApiProperty({
    description: 'Media pipeline ARN — copy MediaPipelineArn from POST /meeting/mediacapture/start response',
    example: 'replace-with-media-pipeline-arn',
  })
  @IsString()
  mediaPipelineId: string;

  @ApiProperty({ description: 'Patient account ID', example: 202 })
  @IsNumber()
  patientId: number;
}
