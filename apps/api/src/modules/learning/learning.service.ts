import { Injectable } from '@nestjs/common';
import type { PracticeRequest, PracticeResponse } from '@tradepilot/shared-types';
import { ApiException } from '../../common/api-error';
import { Database } from '../../persistence/database';
import type { PracticeDocument } from '../../persistence/documents';
import { advancePractice, practiceView } from './practice.engine';

function stateChanged(): ApiException {
  return new ApiException(409, 'PRACTICE_STATE_CHANGED', 'This practice changed in another tab. Reload it before choosing your next action.');
}

@Injectable()
export class LearningService {
  constructor(private readonly db: Database) {}

  private async read(): Promise<PracticeDocument> {
    const current = await this.db.mongo.collection<PracticeDocument>('learning_practice').findOne({ _id: 'first-share-v1' });
    if (!current) throw new Error('Practice account is missing. Run db:migrate.');
    return current;
  }

  async get(): Promise<PracticeResponse> {
    const { trades, ...account } = await this.read();
    return practiceView(account, trades);
  }

  async act(request: PracticeRequest): Promise<PracticeResponse> {
    const { _id, trades, ...current } = await this.read();
    if (current.revision !== request.expectedRevision) throw stateChanged();
    const { account, fill } = advancePractice(current, request.action);
    const nextTrades = request.action === 'RESET' ? [] : trades;
    if (fill) {
      const { dayIndex, ...trade } = fill;
      nextTrades.unshift({ id: String(account.revision), day: dayIndex + 1, ...trade });
    }
    const recentTrades = nextTrades.slice(0, 20);
    const result = await this.db.mongo.collection<PracticeDocument>('learning_practice')
      .updateOne({ _id, revision: current.revision }, { $set: { ...account, trades: recentTrades } });
    if (!result.matchedCount) throw stateChanged();
    return practiceView(account, recentTrades);
  }
}
