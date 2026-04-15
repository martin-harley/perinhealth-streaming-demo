import { ApiProperty } from '@nestjs/swagger';

/**
 * Success response with no data (message only).
 */
export class SuccessMessageResponseDto {
  @ApiProperty({ example: 200 })
  code: number;

  @ApiProperty({ example: 'Operation completed successfully' })
  message: string;
}
