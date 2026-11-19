import type { OpenAPIObject, SchemaObject } from '@nestjs/swagger/dist/interfaces/open-api-spec.interface';

const date: SchemaObject = { type: 'string', format: 'date' };
const timestamp: SchemaObject = { type: 'string', format: 'date-time' };
const nullableDate: SchemaObject = { ...date, nullable: true };
const nullableTimestamp: SchemaObject = { ...timestamp, nullable: true };
const decimal: SchemaObject = { type: 'string', pattern: '^\\d+(\\.\\d{1,8})?$', example: '123.45000000' };

export function addResponseSchemas(document: OpenAPIObject): void {
  const schemas: Record<string, SchemaObject> = {
    ApiError: {
      type: 'object', required: ['code', 'message'], properties: {
        code: { type: 'string', example: 'PROVIDER_UNAVAILABLE' }, message: { type: 'string' },
        retryAfterSeconds: { type: 'integer', minimum: 0 },
      },
    },
    Symbol: {
      type: 'object', required: ['symbol', 'name', 'exchange', 'currency', 'active'], properties: {
        symbol: { type: 'string', example: 'AAPL' }, name: { type: 'string' },
        exchange: { type: 'string', enum: ['NASDAQ', 'NYSE'] }, currency: { type: 'string', enum: ['USD'] }, active: { type: 'boolean' },
      },
    },
    FeaturedSymbol: {
      allOf: [{ $ref: '#/components/schemas/Symbol' }, {
        type: 'object', required: ['category', 'familiarFor', 'studyFocus', 'sourceUrl', 'verifiedOn'], properties: {
          category: { type: 'string', enum: ['TECH', 'AUTOMOTIVE'] }, familiarFor: { type: 'string' },
          studyFocus: { type: 'string' }, sourceUrl: { type: 'string', format: 'uri' }, verifiedOn: date,
        },
      }],
    },
    Series: {
      type: 'object', required: ['timeframe', 'provider', 'feed', 'adjustment', 'fixture'], properties: {
        timeframe: { type: 'string', enum: ['1d'] }, provider: { type: 'string' }, feed: { type: 'string' },
        adjustment: { type: 'string', enum: ['unadjusted'] }, fixture: { type: 'boolean' },
      },
    },
    DailyBar: {
      type: 'object', required: ['sessionDate', 'barTime', 'open', 'high', 'low', 'close', 'volume', 'ingestedAt'], properties: {
        sessionDate: date, barTime: timestamp, open: decimal, high: decimal, low: decimal, close: decimal,
        volume: { type: 'string', pattern: '^\\d+$' }, ingestedAt: timestamp,
      },
    },
    Freshness: {
      type: 'object', required: ['status', 'latestAvailableSession', 'latestCompletedSession', 'lastIngestedAt', 'marketDate', 'sessionStatus', 'calendarFrom', 'calendarTo', 'asOf'], properties: {
        status: { type: 'string', enum: ['EMPTY', 'FRESH', 'STALE'] }, latestAvailableSession: nullableDate,
        latestCompletedSession: nullableDate, lastIngestedAt: nullableTimestamp, marketDate: date,
        sessionStatus: { type: 'string', enum: ['NON_TRADING_DAY', 'BEFORE_OPEN', 'IN_PROGRESS', 'CLOSED'] },
        calendarFrom: date, calendarTo: date, asOf: timestamp,
      },
    },
    SyncRun: {
      type: 'object', required: ['id', 'from', 'to', 'status', 'barCount', 'startedAt', 'completedAt', 'dataTimestamp', 'error'], properties: {
        id: { type: 'string' }, from: date, to: date, status: { type: 'string', enum: ['RUNNING', 'SUCCEEDED', 'FAILED'] },
        barCount: { type: 'integer' }, startedAt: timestamp, completedAt: nullableTimestamp, dataTimestamp: nullableTimestamp,
        error: { nullable: true, allOf: [{ $ref: '#/components/schemas/ApiError' }] },
      },
    },
    WatchlistItem: {
      type: 'object', required: ['symbol', 'notes', 'series', 'freshness', 'lastSync'], properties: {
        symbol: { $ref: '#/components/schemas/Symbol' }, notes: { type: 'string', maxLength: 2000 },
        series: { $ref: '#/components/schemas/Series' }, freshness: { $ref: '#/components/schemas/Freshness' },
        lastSync: { nullable: true, allOf: [{ $ref: '#/components/schemas/SyncRun' }] },
      },
    },
    BarsResponse: {
      type: 'object', required: ['from', 'to', 'symbol', 'series', 'bars', 'gaps', 'freshness', 'lastSync'], properties: {
        from: date, to: date, symbol: { $ref: '#/components/schemas/Symbol' }, series: { $ref: '#/components/schemas/Series' },
        bars: { type: 'array', items: { $ref: '#/components/schemas/DailyBar' } }, gaps: { type: 'array', items: date },
        freshness: { $ref: '#/components/schemas/Freshness' }, lastSync: { nullable: true, allOf: [{ $ref: '#/components/schemas/SyncRun' }] },
      },
    },
    SyncResponse: {
      type: 'object', required: ['symbol', 'series', 'run', 'freshness'], properties: {
        symbol: { type: 'string' }, series: { $ref: '#/components/schemas/Series' },
        run: { $ref: '#/components/schemas/SyncRun' }, freshness: { $ref: '#/components/schemas/Freshness' },
      },
    },
    PracticeResponse: {
      type: 'object', required: ['revision', 'scenario', 'account', 'trades', 'allowedActions', 'liveMarketAssessment'], properties: {
        revision: { type: 'integer', minimum: 0 },
        scenario: {
          type: 'object', required: ['id', 'symbol', 'currency', 'fictional', 'day', 'totalDays', 'price', 'observedPrices', 'assumptions'], properties: {
            id: { type: 'string', enum: ['first-share-v1'] }, symbol: { type: 'string', enum: ['DEMO'] }, fictional: { type: 'boolean', enum: [true] },
            currency: { type: 'string', enum: ['USD'] },
            day: { type: 'integer', minimum: 1 }, totalDays: { type: 'integer' }, price: decimal,
            observedPrices: { type: 'array', items: { type: 'object', required: ['day', 'price'], properties: { day: { type: 'integer' }, price: decimal } } },
            assumptions: { type: 'object', required: ['fees', 'slippage', 'taxesIncluded', 'fxIncluded'], properties: {
              fees: decimal, slippage: decimal, taxesIncluded: { type: 'boolean', enum: [false] }, fxIncluded: { type: 'boolean', enum: [false] },
            } },
          },
        },
        account: { type: 'object', required: ['startingCash', 'cash', 'shares', 'entryPrice', 'positionValue', 'unrealizedPnl', 'realizedPnl', 'equity', 'totalPnl'], properties: {
          startingCash: decimal, cash: decimal, shares: { type: 'integer', enum: [0, 1] }, entryPrice: { ...decimal, nullable: true }, positionValue: decimal,
          unrealizedPnl: { type: 'string', example: '-5.00' }, realizedPnl: { type: 'string', example: '-5.00' }, equity: decimal, totalPnl: { type: 'string', example: '-5.00' },
        } },
        trades: { type: 'array', maxItems: 20, items: { type: 'object', required: ['id', 'action', 'day', 'price', 'realizedPnl'], properties: {
          id: { type: 'string' }, action: { type: 'string', enum: ['BUY', 'SELL'] }, day: { type: 'integer' }, price: decimal, realizedPnl: { type: 'string', nullable: true },
        } } },
        allowedActions: { type: 'array', items: { type: 'string', enum: ['BUY', 'SELL', 'NEXT_DAY', 'RESET'] } },
        liveMarketAssessment: { type: 'string', enum: ['UNAVAILABLE'] },
      },
    },
  };
  document.components = { ...document.components, schemas: { ...document.components?.schemas, ...schemas } };
  const responses = [
    ['/api/symbols', 'get', 'Symbol', true], ['/api/watchlist', 'get', 'WatchlistItem', true],
    ['/api/symbols/featured', 'get', 'FeaturedSymbol', true],
    ['/api/watchlist/{symbol}', 'put', 'WatchlistItem', false],
    ['/api/market-data/{symbol}/bars', 'get', 'BarsResponse', false],
    ['/api/market-data/{symbol}/sync', 'post', 'SyncResponse', false],
    ['/api/learning/practice', 'get', 'PracticeResponse', false],
    ['/api/learning/practice/actions', 'post', 'PracticeResponse', false],
  ] as const;
  for (const [path, method, schema, array] of responses) {
    const operation = document.paths[path][method]!;
    const reference = { $ref: `#/components/schemas/${schema}` };
    operation.responses['200'] = { description: 'Success', content: { 'application/json': { schema: array ? { type: 'array', items: reference } : reference } } };
    operation.responses.default = { description: 'Stable API error code and message', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } };
  }
}
