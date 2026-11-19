import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

export class SymbolParamDto {
  @ApiProperty({ example: 'AAPL', pattern: '^[A-Z][A-Z0-9.-]{0,9}$' })
  @Matches(/^[A-Z][A-Z0-9.-]{0,9}$/)
  symbol!: string;
}

export class DateRangeDto {
  @ApiPropertyOptional({ example: '2026-10-01', description: 'Inclusive; both dates or neither; maximum 366 days' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ example: '2026-11-19' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  to?: string;
}

export class WatchlistBodyDto {
  @ApiPropertyOptional({ maxLength: 2000, description: 'Omit to preserve existing notes' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class SymbolSearchDto {
  @ApiPropertyOptional({ example: 'AAP', maxLength: 40 })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(40)
  query?: string;
}
