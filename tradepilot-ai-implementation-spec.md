# TradePilot AI — Full-stack Implementation Spec

**Repository** `tradepilot-ai` · **Product** TradePilot AI — Personal Edition

เอกสารสำหรับให้ Codex หรือ Claude Code ใช้คู่กับ `tradepilot-ai-personal-blueprint.md` ในการเริ่มโปรเจกต์ ใช้ pnpm workspace แบบ monorepo เพื่อให้ Angular และ NestJS ใช้ TypeScript contracts ชุดเดียวกัน

## 1. Product scope

เครื่องมือวิจัยหุ้น NASDAQ/NYSE สำหรับผู้ใช้คนเดียว รันในเครื่อง ใช้ daily OHLCV สำหรับ swing trading เป้าหมายของ MVP คือ Watchlist → Sync → Scan → Trade Plan → Manual Fill → Journal → AI Review โดยผู้ใช้ส่งคำสั่งซื้อขายเองผ่านโบรกเกอร์ เก็บเฉพาะ market-data credentials ฝั่ง API และเริ่ม AI review ด้วยการ copy context ไปใช้เอง

## 2. Repository layout

```text
tradepilot-ai/
  apps/
    web/                     Angular 18, strict TypeScript
    api/                     NestJS 10, REST + OpenAPI, PostgreSQL 16
  packages/
    shared-types/            DTO contracts and shared enums
    indicators/              Phase 2
    strategy-engine/         Phase 2
    risk-engine/             Phase 2
    backtest-engine/         Phase 3
  deploy/
    docker-compose.yml       Local services
  docs/
    tradepilot-ai-personal-blueprint.md
    tradepilot-ai-implementation-spec.md
  pnpm-workspace.yaml
  .env.example
  README.md
```

Web ใช้ Angular standalone components และ lazy routes แยกตาม feature ให้ API เป็นแหล่งคำนวณ strategy, risk และ P&L กลาง ใช้ PostgreSQL migrations และเปิด ports บน loopback เท่านั้น ใช้ Angular dev proxy สำหรับ `/api` เพื่อให้ frontend เรียก API แบบ same-origin

## 3. Phase 1 — Market Data ทำจบทั้งหน้าบ้านและหลังบ้าน

### Frontend

| Route | หน้าจอ | พฤติกรรม |
| --- | --- | --- |
| `/watchlist` | Watchlist และ symbol picker | เพิ่มจากรายการ symbols ที่ API รองรับ ลบออกจาก watchlist และกด Sync รายตัว |
| `/symbols/:symbol` | Symbol detail | แสดง candlestick รายวันและ volume พร้อมช่วงวันที่, provider, feed, adjustment, วันล่าสุดในตลาดสหรัฐฯ และเวลาที่ sync ล่าสุด |

แยกสถานะ loading, empty, error และ stale ถ้า sync ล้มเหลวให้แสดงข้อความพร้อมปุ่ม retry และคงกราฟข้อมูลเดิมถ้ามี กรณีข้อมูลล่าสุดยังไม่ครบ session ให้ระบุสถานะชัดเจน ใช้ข้อความหรือไอคอนคู่กับสีสำหรับสถานะสำคัญ

### Backend

NestJS modules ใน Phase 1 ได้แก่ `HealthModule`, `SymbolsModule`, `WatchlistModule`, `MarketDataModule` และ persistence layer สำหรับ migrations และ repositories ใช้ `FixtureMarketDataProvider` เป็นค่าเริ่มต้นสำหรับ dev/test โดยติดป้าย **Fixture data** ใน UI ใช้ interface เดียวกับ live provider และตรวจสอบสิทธิ์ แผน ราคา feed และข้อจำกัดกับผู้ให้บริการก่อนเปิด live adapter

| Method | Path | Contract |
| --- | --- | --- |
| GET | `/api/health` | Readiness รวมสถานะฐานข้อมูล |
| GET | `/api/symbols?query=AAP` | ค้นจาก symbol master ของ MVP |
| GET | `/api/watchlist` | Symbols, notes, freshness และ sync status |
| PUT | `/api/watchlist/:symbol` | เพิ่มหรืออัปเดต notes แบบ idempotent |
| DELETE | `/api/watchlist/:symbol` | ลบรายการ watchlist เก็บ historical data ไว้ |
| GET | `/api/market-data/:symbol/bars?from=YYYY-MM-DD&to=YYYY-MM-DD` | Daily bars เรียงตาม session พร้อม metadata ของ series ที่ใช้ |
| POST | `/api/market-data/:symbol/sync` | Sync ช่วงวันที่จำกัดแบบ synchronous ใน MVP และส่งจำนวน bars กับ data timestamp กลับมา |

ใช้ DTO validation กับ ticker, date range และ request body ส่ง error code ที่ UI ใช้แสดงผลได้ เช่น `SYMBOL_NOT_FOUND`, `SYNC_IN_PROGRESS`, `PROVIDER_UNAVAILABLE` และ `PROVIDER_RATE_LIMITED` ในกรณี sync ชนกันให้คืน `409` และระบุว่าให้ลองใหม่หลังงานปัจจุบันจบ

### PostgreSQL และ data rules

- `symbols` เก็บ ticker, exchange, currency และ active flag ส่วน `watchlist_items` ผูกด้วย `symbol_id` แบบ unique และมี notes
- `ohlcv_bars` เก็บ `session_date`, `bar_time`, OHLCV, provider, feed, adjustment และ `ingested_at` ใช้ unique key ตาม symbol, timeframe, session, provider, feed และ adjustment ดึงกราฟจาก series เดียวในแต่ละครั้ง
- `market_data_sync_runs` บันทึกช่วงข้อมูล สถานะ จำนวนแถว เวลาที่เริ่มและจบ รวมถึง error code แยกเวลาที่ระบบดึงข้อมูลออกจากวันซื้อขายล่าสุด
- เก็บ timestamp แบบ UTC และคำนวณ session ตาม `America/New_York` ใช้ exchange calendar ที่รวมวันหยุดและ early close ในการหา session ล่าสุดที่ปิดแล้ว รวมการตรวจ DST ใน fixture
- ตรวจ OHLCV และชุดข้อมูลครบตามขอบเขตที่ provider ส่งกลับก่อนบันทึก ใช้ upsert ใน transaction และตรวจความซ้ำซ้อนของ sync ในระดับฐานข้อมูล บันทึก error แยกจาก transaction ที่ rollback กำหนด bounded retry สำหรับ transient errors และเคารพ `Retry-After`
- แสดง data gaps ตามจริงและเก็บสถานะ freshness แยกจากผล sync ล่าสุด เก็บราคาด้วย PostgreSQL `NUMERIC` และส่ง decimal values เป็น string ผ่าน API

### Definition of done

- [ ] รัน database, migration และ seed ผ่านคำสั่งใน README ได้จากเครื่องใหม่โดยใช้ fixture data
- [ ] เพิ่ม symbol จากหน้าจอ กด sync แล้วเปิดกราฟรายวันได้พร้อม provenance และ freshness
- [ ] กด sync ช่วงเดิมซ้ำแล้วจำนวนแถว unique เท่าเดิม
- [ ] เมื่อ provider ล้มเหลว UI เห็น error และข้อมูลเดิมยังเปิดดูได้
- [ ] ทดสอบ migrations, Watchlist API, ingest/upsert, freshness รอบวันหยุดและ DST และ web flow หลัก

## 4. Roadmap หลัง Phase 1

| Phase | Frontend | Backend และ data |
| --- | --- | --- |
| 2 — Rules & Risk | `/strategies`, `/scanner`, `/trade-plans` | EMA, RSI, relative volume, strategy versions, scan evidence, risk calculator และ trade-plan CRUD |
| 3 — Backtest & Journal | `/backtests`, `/journal` | Backtest แบบประมวลผลตามเวลา, snapshots, manual fills, fees, P&L และ CSV import/export |
| 4 — AI Review | Copy Analysis Context, journal review และ performance dashboard | Export structured context พร้อม provenance และบันทึก review ที่ผู้ใช้ป้อนกลับมา |

- Scanner ใช้ completed bars และ indicator warm-up เท่านั้น บันทึก snapshot ที่มี strategy version, series, data timestamp, ค่าที่วัด และผลรายเงื่อนไข ใช้ `MATCH`, `NO_MATCH`, `ERROR` ใน spec นี้เพื่อให้สถานะสื่อความตรงกันทั้ง UI และ API
- Risk engine สำหรับ long-only ใช้ decimal arithmetic ตรวจ `stop < entry < target` และจำกัดจำนวนหุ้นเต็มด้วยทั้ง risk budget และ available cash แสดงค่าธรรมเนียมและ slippage assumptions ควบคู่กับผลคำนวณ
- Backtest ประเมินสัญญาณหลัง bar ปิดและเริ่มจำลอง fill ได้เร็วสุดที่ next open บันทึก universe, ข้อมูลที่ใช้, fee/slippage, adjustment และ engine version แยกผล in-sample/out-of-sample และเปิดเผย gaps กับข้อจำกัดของ universe
- Journal รองรับ partial fills โดยกำหนด lot accounting ให้ชัดก่อนคำนวณ realized P&L และป้องกัน duplicate import ผ่าน stable external reference
- AI context ใช้ข้อมูลที่ผู้ใช้ตรวจสอบได้ ตัด secrets จาก export และให้ผู้ใช้ตัดสินใจบันทึกผล review เอง

## 5. Prompt สำหรับเริ่มทำใน Codex หรือ Claude Code

> อ่าน `docs/tradepilot-ai-personal-blueprint.md` และ `docs/tradepilot-ai-implementation-spec.md` แล้ว implement Phase 1 แบบ end-to-end ใน repo `tradepilot-ai` สร้าง pnpm workspace, Angular web, NestJS API, PostgreSQL migrations, Docker Compose และ fixture provider จากนั้นเชื่อม watchlist, sync และกราฟ daily candles ผ่าน API จริง ทดสอบตาม Definition of done และใส่คำสั่ง setup, migrate, seed, run และ test ใน README จำกัดงานรอบนี้ไว้ที่ Phase 1 และรายงานผลทดสอบพร้อมส่วนที่ยังตรวจสอบไม่ได้
