import { Body, Controller, Get, HttpCode, Module, Post } from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IsIn, IsInt, Max, Min } from 'class-validator';
import type { PracticeAction, PracticeRequest, PracticeResponse } from '@tradepilot/shared-types';
import { LearningService } from './learning.service';

class PracticeActionDto implements PracticeRequest {
  @ApiProperty({ enum: ['BUY', 'SELL', 'NEXT_DAY', 'RESET'] })
  @IsIn(['BUY', 'SELL', 'NEXT_DAY', 'RESET'])
  action!: PracticeAction;

  @ApiProperty({ minimum: 0, description: 'Revision returned by the latest GET; stale requests are rejected' })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  expectedRevision!: number;
}

@ApiTags('learning')
@Controller('learning/practice')
class LearningController {
  constructor(private readonly service: LearningService) {}
  @Get()
  @ApiOperation({ summary: 'Persistent fictional one-share lesson; does not assess live markets' })
  get(): Promise<PracticeResponse> { return this.service.get(); }

  @Post('actions')
  @HttpCode(200)
  @ApiOperation({ summary: 'Buy/sell one fictional share, advance the scripted day, or reset only this lesson' })
  @ApiResponse({ status: 409, description: 'PRACTICE_STATE_CHANGED; reload before acting again' })
  act(@Body() body: PracticeActionDto): Promise<PracticeResponse> { return this.service.act(body); }
}

@Module({ controllers: [LearningController], providers: [LearningService] })
export class LearningModule {}
