//! SQLite 연결과 스키마 마이그레이션.
//!
//! 마이그레이션은 `PRAGMA user_version` 으로 몇 번째까지 적용됐는지 기록한다.
//! 새 스키마 변경은 `MIGRATIONS` 끝에 추가만 하고, 이미 배포된 항목은 절대 고치지 않는다.

use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard};

use rusqlite::Connection;

use crate::error::{AppError, AppResult};

/// v1: 태그, 할 일, 설정
const V1_CORE: &str = r#"
CREATE TABLE tags (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    color       TEXT NOT NULL,
    sort_order  INTEGER NOT NULL,
    created_at  TEXT NOT NULL
);

CREATE TABLE tasks (
    id           TEXT PRIMARY KEY,
    title        TEXT NOT NULL,
    description  TEXT NOT NULL DEFAULT '',
    date         TEXT,              -- YYYY-MM-DD, NULL 이면 "언젠가 할 일"
    due_time     TEXT,              -- HH:MM, date 가 있을 때만 의미 있음
    tag_id       TEXT REFERENCES tags(id) ON DELETE SET NULL,
    done         INTEGER NOT NULL DEFAULT 0,
    sort_order   INTEGER NOT NULL,  -- 생성 순서. 완료해도 바뀌지 않는다 (F-10)
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
);
CREATE INDEX idx_tasks_date ON tasks(date);

CREATE TABLE settings (
    key    TEXT PRIMARY KEY,
    value  TEXT NOT NULL
);

-- 시안의 기본 태그 (PRD 4. 디자인 방향)
INSERT INTO tags (id, name, color, sort_order, created_at) VALUES
    ('tag-study',  '공부', 'purple', 1, datetime('now')),
    ('tag-life',   '생활', 'yellow', 2, datetime('now')),
    ('tag-job',    '취업', 'sky',    3, datetime('now')),
    ('tag-hw',     '과제', 'orange', 4, datetime('now')),
    ('tag-health', '운동', 'green',  5, datetime('now'));
"#;

/// v2: 보낸 마감 알림 기록. 같은 마감 시각에 대해 알림을 두 번 보내지 않는다.
/// 마감 시각이 바뀌면(due_at 이 달라지면) 새 알림으로 본다.
const V2_NOTIFICATIONS: &str = r#"
CREATE TABLE sent_notifications (
    task_id  TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    due_at   TEXT NOT NULL,     -- YYYY-MM-DDTHH:MM (로컬 시각)
    sent_at  TEXT NOT NULL,
    PRIMARY KEY (task_id, due_at)
);
"#;

/// v3: 구글 캘린더 동기화
/// - tasks.google_etag: 마지막으로 구글과 주고받은 일정 etag. NULL 이면 구글에 올라가 있지 않음
/// - outbox: 구글로 보낼 변경 대기열 (Transactional Outbox). 할 일 변경과 같은 트랜잭션에서 쌓인다.
///   할 일 하나당 최신 상태만 의미 있으므로 새로 쌓을 때 같은 task_id 의 이전 항목은 지운다.
const V3_GOOGLE_SYNC: &str = r#"
ALTER TABLE tasks ADD COLUMN google_etag TEXT;

CREATE TABLE outbox (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id          TEXT NOT NULL,
    op               TEXT NOT NULL CHECK (op IN ('upsert', 'delete')),
    created_at       TEXT NOT NULL,
    attempts         INTEGER NOT NULL DEFAULT 0,
    next_attempt_at  TEXT NOT NULL,   -- RFC3339 UTC, 재시도 시각 (지수 백오프)
    last_error       TEXT
);
CREATE INDEX idx_outbox_task ON outbox(task_id);
"#;

/// v4: 달력에 함께 보여줄 구글 캘린더 일정 캐시 (앱이 만든 일정은 제외, F-24)
/// 동기화 때마다 표시 범위 전체를 새로 받아 통째로 바꾼다. 반복 일정은 하나하나 펼친 상태로 저장된다.
const V4_GOOGLE_EVENTS: &str = r#"
CREATE TABLE google_events (
    id          TEXT PRIMARY KEY,
    summary     TEXT NOT NULL,
    start_date  TEXT NOT NULL,   -- YYYY-MM-DD (로컬)
    end_date    TEXT NOT NULL,   -- YYYY-MM-DD, 이 날짜까지 포함
    start_time  TEXT,            -- HH:MM, 종일 일정이면 NULL
    end_time    TEXT,
    html_link   TEXT
);
CREATE INDEX idx_google_events_start ON google_events(start_date);
"#;

/// v5: 기간 일정 — 월간 달력에 날짜 밑으로 선을 그어 표시하는 여러 날짜 일정 (앱 안에서만 쓴다)
const V5_PERIODS: &str = r#"
CREATE TABLE periods (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    start_date  TEXT NOT NULL,   -- YYYY-MM-DD
    end_date    TEXT NOT NULL,   -- YYYY-MM-DD, 이 날짜까지 포함
    tag_id      TEXT REFERENCES tags(id) ON DELETE SET NULL,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
CREATE INDEX idx_periods_start ON periods(start_date);
"#;

/// v6: 날짜별 체크리스트 순서. 할 일과 구글 캘린더 일정을 섞어서 순서를 정할 수 있게 한다.
/// 구글 일정 캐시는 동기화 때마다 통째로 바뀌므로 순서는 일정 ID 로 따로 기억한다.
const V6_DAY_ORDER: &str = r#"
CREATE TABLE day_order (
    date      TEXT NOT NULL,      -- YYYY-MM-DD
    item_id   TEXT NOT NULL,      -- 할 일 ID 또는 "gcal:" + 구글 일정 ID
    position  INTEGER NOT NULL,
    PRIMARY KEY (date, item_id)
);
"#;

/// v7: 업무 방 프로젝트 (F-34~F-37). 상태는 active(진행 중) / paused(보류) / done(완료, 보관함)
const V7_PROJECTS: &str = r#"
CREATE TABLE projects (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    tag_id        TEXT REFERENCES tags(id) ON DELETE SET NULL,
    goal          TEXT NOT NULL DEFAULT '',   -- 한 줄 목표
    status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'done')),
    deadline      TEXT,                       -- YYYY-MM-DD, 선택
    sort_order    INTEGER NOT NULL,           -- 만든 순서
    completed_at  TEXT,                       -- 완료한 시각 (보관함 정렬용)
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);
"#;

/// v8: 프로젝트의 하위 할 일 (F-39). 날짜·시간이 없고, 프로젝트를 지우면 함께 지워진다
const V8_PROJECT_TASKS: &str = r#"
CREATE TABLE project_tasks (
    id          TEXT PRIMARY KEY,
    project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    done        INTEGER NOT NULL DEFAULT 0,
    sort_order  INTEGER NOT NULL,   -- 프로젝트 안의 순서. 맨 위의 안 끝난 항목이 "다음 할 일" (F-40)
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
CREATE INDEX idx_project_tasks_project ON project_tasks(project_id, sort_order);
"#;

/// v9: 프로젝트 메모 (F-63). 날짜 없이 자유롭게 쓰는 칸 하나
const V9_PROJECT_MEMO: &str = r#"
ALTER TABLE projects ADD COLUMN memo TEXT NOT NULL DEFAULT '';
"#;

/// v10: 업무 방 대시보드 격자 (F-57~F-62). 가로 6칸, 카드는 1~3칸 × 1~3칸.
/// 이미 있던 프로젝트는 모두 1x1 로, 만든 순서대로 위에서부터 왼쪽부터 채운다.
const V10_PROJECT_GRID: &str = r#"
ALTER TABLE projects ADD COLUMN grid_x INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN grid_y INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN grid_w INTEGER NOT NULL DEFAULT 1;
ALTER TABLE projects ADD COLUMN grid_h INTEGER NOT NULL DEFAULT 1;
UPDATE projects SET
    grid_x = (SELECT (COUNT(*) - 1) % 6 FROM projects p2 WHERE p2.sort_order <= projects.sort_order),
    grid_y = (SELECT (COUNT(*) - 1) / 6 FROM projects p2 WHERE p2.sort_order <= projects.sort_order);
"#;

/// v11: 작업 기록 (F-46)과 링크 모음 (F-49~F-51). 프로젝트를 지우면 함께 지워진다 (F-38)
const V11_NOTES_LINKS: &str = r#"
CREATE TABLE project_notes (
    id          TEXT PRIMARY KEY,
    project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    date        TEXT NOT NULL,   -- YYYY-MM-DD. 가장 최근 기록의 날짜가 "마지막 작업 날짜" (F-47)
    body        TEXT NOT NULL,   -- 여러 줄
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
CREATE INDEX idx_project_notes_project ON project_notes(project_id, date);

CREATE TABLE project_links (
    id          TEXT PRIMARY KEY,
    project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name        TEXT NOT NULL DEFAULT '',   -- 비어 있으면 주소를 보여준다
    url         TEXT NOT NULL,              -- http:// 또는 https:// 만
    sort_order  INTEGER NOT NULL,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
CREATE INDEX idx_project_links_project ON project_links(project_id, sort_order);
"#;

/// 프로젝트에서 달력으로 복사한 할 일 (F-42~F-45, F-46a/b).
/// - project_id: 어느 프로젝트에서 왔는지. 프로젝트를 지우면 복사본은 남고 연결만 끊긴다 (F-38)
/// - auto_note_id / auto_note_line: 완료할 때 작업 기록에 자동으로 붙인 줄. 완료를 취소하면 이 줄을 지운다
const V12_PROJECT_COPIES: &str = r#"
ALTER TABLE tasks ADD COLUMN project_id TEXT REFERENCES projects(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN auto_note_id TEXT;
ALTER TABLE tasks ADD COLUMN auto_note_line TEXT;
CREATE INDEX idx_tasks_project ON tasks(project_id);
"#;

/// v13: 프로젝트 마감 주간 (F-53~F-55). 프로젝트에 묶인 기간 일정은 프로젝트를 지우면 같이 지운다 (F-38)
const V13_DEADLINE_WEEKS: &str = r#"
ALTER TABLE periods ADD COLUMN project_id TEXT REFERENCES projects(id) ON DELETE CASCADE;
CREATE INDEX idx_periods_project ON periods(project_id);
-- 이미 마감일이 있는 진행 중·보류 프로젝트의 마감 주간을 만든다
INSERT INTO periods (id, title, start_date, end_date, tag_id, project_id, created_at, updated_at)
SELECT lower(hex(randomblob(16))), name || ' 마감 주간', date(deadline, '-6 days'), deadline, tag_id, id,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM projects WHERE status != 'done' AND deadline IS NOT NULL;
"#;

const MIGRATIONS: &[&str] = &[
    V1_CORE,
    V2_NOTIFICATIONS,
    V3_GOOGLE_SYNC,
    V4_GOOGLE_EVENTS,
    V5_PERIODS,
    V6_DAY_ORDER,
    V7_PROJECTS,
    V8_PROJECT_TASKS,
    V9_PROJECT_MEMO,
    V10_PROJECT_GRID,
    V11_NOTES_LINKS,
    V12_PROJECT_COPIES,
    V13_DEADLINE_WEEKS,
];

/// 백그라운드 작업(알림, 동기화)과 명령 처리기가 함께 쓰는 DB 핸들
#[derive(Clone)]
pub struct Db(Arc<Mutex<Connection>>);

impl Db {
    pub fn open(path: &Path) -> AppResult<Self> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| AppError::Other(e.to_string()))?;
        }
        Self::init(Connection::open(path)?)
    }

    #[cfg(test)]
    pub fn open_in_memory() -> AppResult<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(mut conn: Connection) -> AppResult<Self> {
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;",
        )?;
        migrate(&mut conn)?;
        Ok(Db(Arc::new(Mutex::new(conn))))
    }

    pub fn conn(&self) -> MutexGuard<'_, Connection> {
        // 다른 스레드가 패닉으로 잠금을 오염시켜도 데이터는 SQLite 에 있으므로 계속 진행한다
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

fn migrate(conn: &mut Connection) -> AppResult<()> {
    let current = conn.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))? as usize;
    for (i, sql) in MIGRATIONS.iter().enumerate().skip(current) {
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", (i + 1) as i64)?;
        tx.commit()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_apply_and_are_idempotent() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("t.db");
        {
            let db = Db::open(&path).unwrap();
            let n: i64 = db.conn().query_row("SELECT COUNT(*) FROM tags", [], |r| r.get(0)).unwrap();
            assert_eq!(n, 5);
        }
        // 다시 열어도 마이그레이션이 중복 적용되지 않는다
        let db = Db::open(&path).unwrap();
        let v: i64 = db.conn().query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(v as usize, MIGRATIONS.len());
    }

    #[test]
    fn grid_migration_lays_out_existing_projects_in_rows_of_six() {
        let mut conn = Connection::open_in_memory().unwrap();
        // v9 까지만 적용한 예전 DB 를 흉내 낸다
        for (i, sql) in MIGRATIONS.iter().enumerate().take(9) {
            conn.execute_batch(sql).unwrap();
            conn.pragma_update(None, "user_version", (i + 1) as i64).unwrap();
        }
        for n in 1..=7 {
            conn.execute(
                "INSERT INTO projects (id, name, sort_order, created_at, updated_at) VALUES (?1, ?1, ?2, 't', 't')",
                rusqlite::params![format!("p{n}"), n * 10],
            )
            .unwrap();
        }
        migrate(&mut conn).unwrap();
        let mut stmt = conn.prepare("SELECT grid_x, grid_y, grid_w, grid_h FROM projects ORDER BY sort_order").unwrap();
        let got: Vec<(i64, i64, i64, i64)> =
            stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))).unwrap().map(Result::unwrap).collect();
        assert_eq!(got[0], (0, 0, 1, 1));
        assert_eq!(got[5], (5, 0, 1, 1));
        assert_eq!(got[6], (0, 1, 1, 1));
    }

    #[test]
    fn deadline_migration_adds_weeks_for_open_projects() {
        let mut conn = Connection::open_in_memory().unwrap();
        for (i, sql) in MIGRATIONS.iter().enumerate().take(12) {
            conn.execute_batch(sql).unwrap();
            conn.pragma_update(None, "user_version", (i + 1) as i64).unwrap();
        }
        for (id, status, deadline) in [("a", "active", Some("2026-12-31")), ("b", "done", Some("2026-12-31")), ("c", "paused", None)] {
            conn.execute(
                "INSERT INTO projects (id, name, status, deadline, sort_order, created_at, updated_at) VALUES (?1, ?1, ?2, ?3, 1, 't', 't')",
                rusqlite::params![id, status, deadline],
            )
            .unwrap();
        }
        migrate(&mut conn).unwrap();
        let got: (String, String, String, String) = conn
            .query_row("SELECT title, start_date, end_date, project_id FROM periods", [], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
            })
            .unwrap();
        assert_eq!(got, ("a 마감 주간".into(), "2026-12-25".into(), "2026-12-31".into(), "a".into()));
    }
}
