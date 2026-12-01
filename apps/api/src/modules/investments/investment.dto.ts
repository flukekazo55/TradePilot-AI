import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import type { FilingInput, RebalanceInput, DcaRequest, FundScreenRequest, InvestmentCurrency, InvestmentObjective, InvestmentPlatform, RiskAnswers, TransactionInput, TransactionType } from '@tradepilot/shared-types';

export const transactionTypes = ['BUY', 'SELL', 'DIVIDEND', 'DEPOSIT', 'WITHDRAWAL', 'FEE'] as const;
export const platforms = ['SCB_EASY', 'FUND_CLICK', 'OTHER'] as const;
const objectives = ['PRESERVE', 'INCOME', 'GROWTH'] as const;
export const assetPattern = /^[A-Z][A-Z0-9&()./-]{0,29}$/;

export class RiskAnswersDto implements RiskAnswers {
  @ApiProperty({ minimum: 0, maximum: 4 })
  @IsInt() @Min(0) @Max(4) experience!: number;
  @ApiProperty({ enum: objectives })
  @IsIn(objectives) objective!: InvestmentObjective;
  @ApiProperty({ type: String, example: '500' })
  @IsString() @MaxLength(21) monthly!: string;
  @ApiProperty({ minimum: 1, maximum: 50 })
  @IsInt() @Min(1) @Max(50) horizon!: number;
  @ApiProperty({ minimum: 0, maximum: 4 })
  @IsInt() @Min(0) @Max(4) emergency!: number;
  @ApiProperty({ minimum: 0, maximum: 4 })
  @IsInt() @Min(0) @Max(4) liquidity!: number;
  @ApiProperty({ minimum: 0, maximum: 4 })
  @IsInt() @Min(0) @Max(4) stability!: number;
  @ApiProperty({ minimum: 0, maximum: 4 })
  @IsInt() @Min(0) @Max(4) maxLoss!: number;
  @ApiProperty({ minimum: 0, maximum: 4 })
  @IsInt() @Min(0) @Max(4) reaction!: number;
  @ApiProperty({ minimum: 0, maximum: 4 })
  @IsInt() @Min(0) @Max(4) obligations!: number;
}

export class FundScreenDto implements FundScreenRequest {
  @ApiProperty({ type: String, example: '500' })
  @IsString() @MaxLength(21) initial!: string;
  @ApiProperty({ type: String, example: '500' })
  @IsString() @MaxLength(21) monthly!: string;
  @ApiProperty({ minimum: 1, maximum: 8 })
  @IsInt() @Min(1) @Max(8) maxRisk!: number;
  @ApiProperty({ minimum: 1, maximum: 50 })
  @IsInt() @Min(1) @Max(50) horizon!: number;
  @ApiProperty({ minimum: 0, maximum: 30 })
  @IsInt() @Min(0) @Max(30) liquidity!: number;
  @ApiProperty({ enum: objectives })
  @IsIn(objectives) objective!: InvestmentObjective;
  @ApiProperty({ enum: [...platforms, 'ANY'] })
  @IsIn([...platforms, 'ANY']) platform!: InvestmentPlatform | 'ANY';
}

export class DcaDto implements DcaRequest {
  @ApiProperty({ type: String, example: '500' })
  @IsString() @MaxLength(21) initial!: string;
  @ApiProperty({ type: String, example: '500' })
  @IsString() @MaxLength(21) monthly!: string;
  @ApiProperty({ minimum: 1, maximum: 30 })
  @IsInt() @Min(1) @Max(30) years!: number;
  @ApiProperty({ type: String, example: '-5.5' })
  @IsString() @MaxLength(9) annualReturn!: string;
  @ApiProperty({ type: String, example: '0.5' })
  @IsString() @MaxLength(12) annualFee!: string;
  @ApiProperty({ type: String, example: '0.5' })
  @IsString() @MaxLength(12) inflation!: string;
}

export class PriceDto {
  @ApiProperty({ example: 'SCBFP' })
  @Matches(assetPattern) code!: string;
  @ApiProperty({ type: String, format: 'date' })
  @IsString() @MaxLength(10) date!: string;
  @ApiProperty({ type: String, example: '13.9051' })
  @IsString() @MaxLength(21) price!: string;
  @ApiProperty({ format: 'uri' })
  @IsString() @MaxLength(2048) sourceUrl!: string;
}

export class PriceBatchDto {
  @ApiProperty({ type: [PriceDto], minItems: 1, maxItems: 200 })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => PriceDto)
  rows!: PriceDto[];
}

export class TransactionDto implements TransactionInput {
  @ApiProperty({ type: String, format: 'date' })
  @IsString() @MaxLength(10) date!: string;
  @ApiProperty({ enum: transactionTypes })
  @IsIn(transactionTypes) type!: TransactionType;
  @ApiPropertyOptional({ type: String, nullable: true, example: 'SCBFP' })
  @IsOptional() @Matches(assetPattern) asset!: string | null;
  @ApiProperty({ enum: ['THB', 'USD'] })
  @IsIn(['THB', 'USD']) currency!: InvestmentCurrency;
  @ApiProperty({ enum: platforms })
  @IsIn(platforms) platform!: InvestmentPlatform;
  @ApiProperty({ type: String, example: '500' })
  @IsString() @MaxLength(21) amount!: string;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Required for BUY and SELL.' })
  @IsOptional() @IsString() @MaxLength(21) units!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'THB per USD. Required for USD transactions.' })
  @IsOptional() @IsString() @MaxLength(21) fx!: string | null;
  @ApiProperty({ enum: ['EXTERNAL', 'CASH'] })
  @IsIn(['EXTERNAL', 'CASH']) funding!: TransactionInput['funding'];
  @ApiPropertyOptional({ type: String, maxLength: 80 })
  @IsOptional() @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/) reference?: string;
}

export class CsvDto {
  @ApiProperty({ maxLength: 90000 })
  @IsString() @MaxLength(90000) csv!: string;
}

export class UnlockDto {
  @ApiProperty({ format: 'password', writeOnly: true })
  @IsString() @MaxLength(128) key!: string;
}

export class FilingDto implements FilingInput {
  @ApiProperty({ example: 'AAPL' })
  @Matches(assetPattern) code!: string;
  @ApiProperty({ type: String, format: 'date' })
  @IsString() @MaxLength(10) periodEnd!: string;
  @ApiProperty({ type: String, format: 'date' })
  @IsString() @MaxLength(10) filedOn!: string;
  @ApiProperty({ type: String, format: 'uri' })
  @IsString() @MaxLength(2048) sourceUrl!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, example: { revenue: '478834', dilutedEps: '8.98' } })
  @IsObject() values!: FilingInput['values'];
}

class TargetWeightDto {
  @ApiProperty({ example: 'CASH' })
  @Matches(assetPattern) code!: string;
  @ApiProperty({ type: String, example: '25' })
  @IsString() @MaxLength(21) weight!: string;
}

export class RebalanceDto implements RebalanceInput {
  @ApiProperty({ type: [TargetWeightDto], minItems: 1, maxItems: 60 })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(60) @ValidateNested({ each: true }) @Type(() => TargetWeightDto)
  targets!: TargetWeightDto[];
  @ApiProperty({ type: String, example: '0.25' })
  @IsString() @MaxLength(21) feePercent!: string;
  @ApiProperty({ type: String, example: '0' })
  @IsString() @MaxLength(21) taxReserveThb!: string;
}
