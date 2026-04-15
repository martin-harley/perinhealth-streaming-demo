import { ApiProperty } from '@nestjs/swagger';
import { SuccessMessageResponseDto } from './success-response.dto';

/**
 * Transcript segment DTO.
 */
export class TranscriptSegmentDto {
  @ApiProperty({ description: 'Time in MM:SS format' })
  time: string;

  @ApiProperty({ description: 'Speaker (Clinician or Patient)' })
  speaker: string;

  @ApiProperty({ description: 'Transcript text' })
  text: string;
}

/**
 * Linked segment DTO.
 */
export class LinkedSegmentDto {
  @ApiProperty({ description: 'Segment content' })
  content: string;

  @ApiProperty({ description: 'Time in MM:SS format' })
  time: string;
}

/**
 * Summary DTO.
 */
export class SummaryDto {
  @ApiProperty({ description: 'Summary text' })
  summary: string;

  @ApiProperty({ type: [LinkedSegmentDto], description: 'Linked transcript segments' })
  linkedSegments: LinkedSegmentDto[];
}

/**
 * Clinical document section DTO.
 */
export class ClinicalDocumentSectionDto {
  @ApiProperty({ description: 'Section name' })
  SectionName: string;

  @ApiProperty({ type: [SummaryDto], description: 'Summaries' })
  Summaries: SummaryDto[];
}

/**
 * HealthScribe files response data.
 */
export class HealthScribeFilesResponseDataDto {
  @ApiProperty({ type: [ClinicalDocumentSectionDto], description: 'Clinical document sections' })
  ClinicalDocument: ClinicalDocumentSectionDto[];

  @ApiProperty({ type: [TranscriptSegmentDto], description: 'Transcript segments' })
  Transcript: TranscriptSegmentDto[];

  @ApiProperty({ description: 'Audio presigned URL' })
  Audio: string;
}

/**
 * HealthScribe files response DTO.
 */
export class HealthScribeFilesResponseDto extends SuccessMessageResponseDto {
  @ApiProperty({ type: HealthScribeFilesResponseDataDto, description: 'HealthScribe files data' })
  data: HealthScribeFilesResponseDataDto;
}
