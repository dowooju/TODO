//! 할 일 / 태그 / 설정 저장소. 모든 함수는 `&Connection` 을 받으므로
//! 트랜잭션(`Transaction` 은 `Connection` 으로 역참조됨) 안에서도 그대로 쓸 수 있다.

use chrono::{NaiveDate, NaiveTime, Utc};
use rusqlite::{params, Connection, OptionalExtension, Row};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{DayOrder, GoogleEvent, Period, PeriodInput, Settings, Tag, TagInput, Task, TaskInput};

pub const TAG_COLORS: &[&str] = &["purple", "yellow", "sky", "orange", "green", "pink", "teal", "gray"];

pub fn now() -> String {
    Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

// ───────────────────────── 검증 ─────────────────────────

pub fn normalize_date(date: Option<String>) -> AppResult<Option<String>> {
    match date.map(|d| d.trim().to_string()).filter(|d| !d.is_empty()) {
        None => Ok(None),
        Some(d) => NaiveDate::parse_from_str(&d, "%Y-%m-%d")
            .map(|v| Some(v.format("%Y-%m-%d").to_string()))
            .map_err(|_| AppError::Invalid(format!("날짜 형식이 올바르지 않습니다: {d}"))),
    }
}

pub fn normalize_time(time: Option<String>) -> AppResult<Option<String>> {
    match time.map(|t| t.trim().to_string()).filter(|t| !t.is_empty()) {
        None => Ok(None),
        Some(t) => NaiveTime::parse_from_str(&t, "%H:%M")
            .map(|v| Some(v.format("%H:%M").to_string()))
            .map_err(|_| AppError::Invalid(format!("시간 형식이 올바르지 않습니다: {t}"))),
    }
}

pub(crate) fn normalize_title(title: &str) -> AppResult<String> {
    let t = title.trim();
    if t.is_empty() {
        return Err(AppError::Invalid("제목을 입력해 주세요.".into()));
    }
    Ok(t.to_string())
}

pub(crate) fn normalize_tag_id(conn: &Connection, tag_id: Option<String>) -> AppResult<Option<String>> {
    match tag_id.filter(|t| !t.is_empty()) {
        None => Ok(None),
        Some(id) => {
            let exists: bool =
                conn.query_row("SELECT EXISTS(SELECT 1 FROM tags WHERE id = ?1)", [&id], |r| r.get(0))?;
            if exists {
                Ok(Some(id))
            } else {
                Err(AppError::NotFound(format!("태그 {id}")))
            }
        }
    }
}

// ───────────────────────── 할 일 ─────────────────────────

const TASK_COLUMNS: &str =
    "id, title, description, date, due_time, tag_id, done, sort_order, created_at, updated_at, project_id";

fn row_to_task(r: &Row) -> rusqlite::Result<Task> {
    Ok(Task {
        id: r.get(0)?,
        title: r.get(1)?,
        description: r.get(2)?,
        date: r.get(3)?,
        due_time: r.get(4)?,
        tag_id: r.get(5)?,
        done: r.get(6)?,
        sort_order: r.get(7)?,
        created_at: r.get(8)?,
        updated_at: r.get(9)?,
        project_id: r.get(10)?,
    })
}

pub fn list_tasks(conn: &Connection) -> AppResult<Vec<Task>> {
    let mut stmt = conn.prepare(&format!("SELECT {TASK_COLUMNS} FROM tasks ORDER BY sort_order"))?;
    let rows = stmt.query_map([], row_to_task)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn find_task(conn: &Connection, id: &str) -> AppResult<Option<Task>> {
    Ok(conn
        .query_row(&format!("SELECT {TASK_COLUMNS} FROM tasks WHERE id = ?1"), [id], row_to_task)
        .optional()?)
}

pub fn get_task(conn: &Connection, id: &str) -> AppResult<Task> {
    find_task(conn, id)?.ok_or_else(|| AppError::NotFound(format!("할 일 {id}")))
}

pub fn create_task(conn: &Connection, input: TaskInput) -> AppResult<Task> {
    let title = normalize_title(&input.title)?;
    let date = normalize_date(input.date)?;
    // 날짜 없는 할 일에는 마감 시간이 의미가 없다
    let due_time = if date.is_some() { normalize_time(input.due_time)? } else { None };
    let tag_id = normalize_tag_id(conn, input.tag_id)?;
    let id = Uuid::new_v4().to_string();
    let ts = now();
    let next_order: i64 =
        conn.query_row("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM tasks", [], |r| r.get(0))?;
    conn.execute(
        "INSERT INTO tasks (id, title, description, date, due_time, tag_id, done, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, ?8, ?8)",
        params![id, title, input.description, date, due_time, tag_id, next_order, ts],
    )?;
    get_task(conn, &id)
}

pub fn update_task(conn: &Connection, id: &str, input: TaskInput) -> AppResult<Task> {
    get_task(conn, id)?;
    let title = normalize_title(&input.title)?;
    let date = normalize_date(input.date)?;
    let due_time = if date.is_some() { normalize_time(input.due_time)? } else { None };
    let tag_id = normalize_tag_id(conn, input.tag_id)?;
    conn.execute(
        "UPDATE tasks SET title = ?2, description = ?3, date = ?4, due_time = ?5, tag_id = ?6, updated_at = ?7
         WHERE id = ?1",
        params![id, title, input.description, date, due_time, tag_id, now()],
    )?;
    get_task(conn, id)
}

pub fn set_task_done(conn: &Connection, id: &str, done: bool) -> AppResult<Task> {
    let n = conn.execute(
        "UPDATE tasks SET done = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, done, now()],
    )?;
    if n == 0 {
        return Err(AppError::NotFound(format!("할 일 {id}")));
    }
    get_task(conn, id)
}

/// 날짜만 바꾼다. 날짜를 지우면 "언젠가 할 일"로 돌아가고 마감 시간도 지운다 (F-11, F-12~F-14)
pub fn set_task_date(conn: &Connection, id: &str, date: Option<String>) -> AppResult<Task> {
    let date = normalize_date(date)?;
    let n = if date.is_some() {
        conn.execute("UPDATE tasks SET date = ?2, updated_at = ?3 WHERE id = ?1", params![id, date, now()])?
    } else {
        conn.execute(
            "UPDATE tasks SET date = NULL, due_time = NULL, updated_at = ?2 WHERE id = ?1",
            params![id, now()],
        )?
    };
    if n == 0 {
        return Err(AppError::NotFound(format!("할 일 {id}")));
    }
    get_task(conn, id)
}

pub fn delete_task(conn: &Connection, id: &str) -> AppResult<()> {
    conn.execute("DELETE FROM tasks WHERE id = ?1", [id])?;
    Ok(())
}

/// 할 일 순서 바꾸기. `ids` 는 같은 묶음(같은 날짜, 또는 언젠가 할 일의 같은 태그) 안의 새 순서다.
/// 그 묶음이 원래 쓰던 sort_order 값들을 새 순서대로 다시 나눠 가지므로 다른 할 일의 순서에는 영향이 없다.
/// 구글로 보낼 내용이 아니므로 updated_at 은 건드리지 않는다.
pub fn reorder_tasks(conn: &Connection, ids: &[String]) -> AppResult<()> {
    let mut orders = Vec::with_capacity(ids.len());
    for id in ids {
        orders.push(get_task(conn, id)?.sort_order);
    }
    orders.sort_unstable();
    for (id, order) in ids.iter().zip(orders) {
        conn.execute("UPDATE tasks SET sort_order = ?2 WHERE id = ?1", params![id, order])?;
    }
    Ok(())
}

// ───────────────────────── 날짜별 순서 ─────────────────────────

pub fn list_day_orders(conn: &Connection) -> AppResult<Vec<DayOrder>> {
    let mut stmt = conn.prepare("SELECT date, item_id FROM day_order ORDER BY date, position")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    let mut out: Vec<DayOrder> = Vec::new();
    for row in rows {
        let (date, id) = row?;
        match out.last_mut() {
            Some(last) if last.date == date => last.ids.push(id),
            _ => out.push(DayOrder { date, ids: vec![id] }),
        }
    }
    Ok(out)
}

/// 그 날짜의 순서를 통째로 바꾼다
pub fn set_day_order(conn: &Connection, date: &str, ids: &[String]) -> AppResult<()> {
    let date = normalize_date(Some(date.to_string()))?.ok_or_else(|| AppError::Invalid("날짜가 없습니다.".into()))?;
    conn.execute("DELETE FROM day_order WHERE date = ?1", [&date])?;
    let mut stmt = conn.prepare("INSERT OR IGNORE INTO day_order (date, item_id, position) VALUES (?1, ?2, ?3)")?;
    for (i, id) in ids.iter().enumerate() {
        stmt.execute(params![date, id, i as i64])?;
    }
    Ok(())
}

// ───────────────────────── 태그 ─────────────────────────

fn validate_tag(input: &TagInput) -> AppResult<(String, String)> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(AppError::Invalid("태그 이름을 입력해 주세요.".into()));
    }
    if !TAG_COLORS.contains(&input.color.as_str()) {
        return Err(AppError::Invalid(format!("지원하지 않는 색상입니다: {}", input.color)));
    }
    Ok((name.to_string(), input.color.clone()))
}

fn row_to_tag(r: &Row) -> rusqlite::Result<Tag> {
    Ok(Tag { id: r.get(0)?, name: r.get(1)?, color: r.get(2)?, sort_order: r.get(3)? })
}

pub fn list_tags(conn: &Connection) -> AppResult<Vec<Tag>> {
    let mut stmt = conn.prepare("SELECT id, name, color, sort_order FROM tags ORDER BY sort_order")?;
    let rows = stmt.query_map([], row_to_tag)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn get_tag(conn: &Connection, id: &str) -> AppResult<Tag> {
    conn.query_row("SELECT id, name, color, sort_order FROM tags WHERE id = ?1", [id], row_to_tag)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("태그 {id}")))
}

pub fn create_tag(conn: &Connection, input: TagInput) -> AppResult<Tag> {
    let (name, color) = validate_tag(&input)?;
    let id = Uuid::new_v4().to_string();
    let next_order: i64 =
        conn.query_row("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM tags", [], |r| r.get(0))?;
    conn.execute(
        "INSERT INTO tags (id, name, color, sort_order, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![id, name, color, next_order, now()],
    )?;
    get_tag(conn, &id)
}

pub fn update_tag(conn: &Connection, id: &str, input: TagInput) -> AppResult<Tag> {
    let (name, color) = validate_tag(&input)?;
    let n = conn.execute("UPDATE tags SET name = ?2, color = ?3 WHERE id = ?1", params![id, name, color])?;
    if n == 0 {
        return Err(AppError::NotFound(format!("태그 {id}")));
    }
    get_tag(conn, id)
}

/// 태그를 지우면 그 태그가 붙은 할 일은 태그 없음이 된다 (ON DELETE SET NULL)
pub fn delete_tag(conn: &Connection, id: &str) -> AppResult<()> {
    conn.execute("DELETE FROM tags WHERE id = ?1", [id])?;
    Ok(())
}

/// 태그 순서 바꾸기. `ids` 순서대로 1, 2, 3... 을 매긴다 (언젠가 할 일 묶음 순서에 반영된다)
pub fn reorder_tags(conn: &Connection, ids: &[String]) -> AppResult<()> {
    for (i, id) in ids.iter().enumerate() {
        conn.execute("UPDATE tags SET sort_order = ?2 WHERE id = ?1", params![id, i as i64 + 1])?;
    }
    Ok(())
}

// ───────────────────────── 기간 일정 ─────────────────────────

const PERIOD_COLUMNS: &str = "id, title, start_date, end_date, tag_id, created_at, updated_at, project_id";

fn row_to_period(r: &Row) -> rusqlite::Result<Period> {
    Ok(Period {
        id: r.get(0)?,
        title: r.get(1)?,
        start_date: r.get(2)?,
        end_date: r.get(3)?,
        tag_id: r.get(4)?,
        created_at: r.get(5)?,
        updated_at: r.get(6)?,
        project_id: r.get(7)?,
    })
}

/// 마감 주간은 프로젝트에서만 바꾼다 (F-54)
fn ensure_not_deadline_week(p: &Period) -> AppResult<()> {
    if p.project_id.is_some() {
        return Err(AppError::Invalid("마감 주간은 프로젝트의 마감일에서 바꿔 주세요.".into()));
    }
    Ok(())
}

pub fn list_periods(conn: &Connection) -> AppResult<Vec<Period>> {
    let mut stmt =
        conn.prepare(&format!("SELECT {PERIOD_COLUMNS} FROM periods ORDER BY start_date, end_date DESC, created_at"))?;
    let rows = stmt.query_map([], row_to_period)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn get_period(conn: &Connection, id: &str) -> AppResult<Period> {
    conn.query_row(&format!("SELECT {PERIOD_COLUMNS} FROM periods WHERE id = ?1"), [id], row_to_period)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("기간 일정 {id}")))
}

/// 제목·날짜를 검사한다. 끝 날짜가 시작보다 앞이면 (거꾸로 끌었을 때) 둘을 바꾼다.
fn normalize_period(conn: &Connection, input: PeriodInput) -> AppResult<(String, String, String, Option<String>)> {
    let title = normalize_title(&input.title)?;
    let start = normalize_date(Some(input.start_date))?
        .ok_or_else(|| AppError::Invalid("시작 날짜를 정해 주세요.".into()))?;
    let end = normalize_date(Some(input.end_date))?
        .ok_or_else(|| AppError::Invalid("끝 날짜를 정해 주세요.".into()))?;
    let (start, end) = if start <= end { (start, end) } else { (end, start) };
    let tag_id = normalize_tag_id(conn, input.tag_id)?;
    Ok((title, start, end, tag_id))
}

pub fn create_period(conn: &Connection, input: PeriodInput) -> AppResult<Period> {
    let (title, start, end, tag_id) = normalize_period(conn, input)?;
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO periods (id, title, start_date, end_date, tag_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
        params![id, title, start, end, tag_id, now()],
    )?;
    get_period(conn, &id)
}

pub fn update_period(conn: &Connection, id: &str, input: PeriodInput) -> AppResult<Period> {
    ensure_not_deadline_week(&get_period(conn, id)?)?;
    let (title, start, end, tag_id) = normalize_period(conn, input)?;
    conn.execute(
        "UPDATE periods SET title = ?2, start_date = ?3, end_date = ?4, tag_id = ?5, updated_at = ?6 WHERE id = ?1",
        params![id, title, start, end, tag_id, now()],
    )?;
    get_period(conn, id)
}

pub fn delete_period(conn: &Connection, id: &str) -> AppResult<()> {
    if let Ok(p) = get_period(conn, id) {
        ensure_not_deadline_week(&p)?;
    }
    conn.execute("DELETE FROM periods WHERE id = ?1", [id])?;
    Ok(())
}

// ───────────────────────── 구글 일정 (표시용) ─────────────────────────

pub fn list_google_events(conn: &Connection) -> AppResult<Vec<GoogleEvent>> {
    let mut stmt = conn.prepare(
        "SELECT id, summary, start_date, end_date, start_time, end_time, html_link
         FROM google_events ORDER BY start_date, start_time IS NOT NULL, start_time",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(GoogleEvent {
            id: r.get(0)?,
            summary: r.get(1)?,
            start_date: r.get(2)?,
            end_date: r.get(3)?,
            start_time: r.get(4)?,
            end_time: r.get(5)?,
            html_link: r.get(6)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// 표시용 일정 캐시를 통째로 바꾼다. 바뀐 것이 있으면 true
pub fn replace_google_events(conn: &Connection, events: &[GoogleEvent]) -> AppResult<bool> {
    if list_google_events(conn)? == sorted(events) {
        return Ok(false);
    }
    conn.execute("DELETE FROM google_events", [])?;
    let mut stmt = conn.prepare(
        "INSERT OR REPLACE INTO google_events (id, summary, start_date, end_date, start_time, end_time, html_link)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )?;
    for e in events {
        stmt.execute(params![e.id, e.summary, e.start_date, e.end_date, e.start_time, e.end_time, e.html_link])?;
    }
    Ok(true)
}

fn sorted(events: &[GoogleEvent]) -> Vec<GoogleEvent> {
    let mut v = events.to_vec();
    v.sort_by(|a, b| {
        (&a.start_date, a.start_time.is_some(), &a.start_time).cmp(&(&b.start_date, b.start_time.is_some(), &b.start_time))
    });
    v.dedup_by(|a, b| a.id == b.id);
    v
}

// ───────────────────────── 설정 ─────────────────────────

pub fn get_setting(conn: &Connection, key: &str) -> AppResult<Option<String>> {
    Ok(conn.query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get(0)).optional()?)
}

pub fn put_setting(conn: &Connection, key: &str, value: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

pub fn get_settings(conn: &Connection) -> AppResult<Settings> {
    let mut s = Settings::default();
    if let Some(v) = get_setting(conn, "notifications_enabled")? {
        s.notifications_enabled = v == "1";
    }
    Ok(s)
}

pub fn save_settings(conn: &Connection, s: &Settings) -> AppResult<()> {
    put_setting(conn, "notifications_enabled", if s.notifications_enabled { "1" } else { "0" })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;

    fn input(title: &str, date: Option<&str>) -> TaskInput {
        TaskInput {
            title: title.into(),
            description: String::new(),
            date: date.map(Into::into),
            due_time: None,
            tag_id: None,
        }
    }

    #[test]
    fn create_requires_title() {
        let db = Db::open_in_memory().unwrap();
        let err = create_task(&db.conn(), input("   ", None)).unwrap_err();
        assert!(matches!(err, AppError::Invalid(_)));
    }

    #[test]
    fn someday_task_drops_due_time() {
        let db = Db::open_in_memory().unwrap();
        let mut i = input("언젠가 동생이랑 게임하기", None);
        i.due_time = Some("10:00".into());
        let t = create_task(&db.conn(), i).unwrap();
        assert_eq!(t.date, None);
        assert_eq!(t.due_time, None);
    }

    #[test]
    fn done_keeps_order() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        let a = create_task(&c, input("a", Some("2026-11-24"))).unwrap();
        let b = create_task(&c, input("b", Some("2026-11-24"))).unwrap();
        set_task_done(&c, &a.id, true).unwrap();
        let ids: Vec<_> = list_tasks(&c).unwrap().into_iter().map(|t| t.id).collect();
        assert_eq!(ids, vec![a.id, b.id]);
    }

    #[test]
    fn clearing_date_returns_to_someday() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        let mut i = input("과제", Some("2026-11-24"));
        i.due_time = Some("23:59".into());
        let t = create_task(&c, i).unwrap();
        let t = set_task_date(&c, &t.id, None).unwrap();
        assert_eq!((t.date, t.due_time), (None, None));
    }

    #[test]
    fn rejects_bad_date_and_time() {
        let db = Db::open_in_memory().unwrap();
        assert!(create_task(&db.conn(), input("x", Some("2026-13-01"))).is_err());
        let mut i = input("x", Some("2026-11-24"));
        i.due_time = Some("25:00".into());
        assert!(create_task(&db.conn(), i).is_err());
    }

    #[test]
    fn deleting_tag_untags_tasks() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        let tag = create_tag(&c, TagInput { name: "독서".into(), color: "pink".into() }).unwrap();
        let mut i = input("책 읽기", None);
        i.tag_id = Some(tag.id.clone());
        let t = create_task(&c, i).unwrap();
        delete_tag(&c, &tag.id).unwrap();
        assert_eq!(get_task(&c, &t.id).unwrap().tag_id, None);
    }

    #[test]
    fn reorder_tasks_only_shuffles_the_group() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        let a = create_task(&c, input("a", Some("2026-12-01"))).unwrap();
        let other = create_task(&c, input("other", Some("2026-12-02"))).unwrap();
        let b = create_task(&c, input("b", Some("2026-12-01"))).unwrap();
        reorder_tasks(&c, &[b.id.clone(), a.id.clone()]).unwrap();
        let ids: Vec<_> = list_tasks(&c).unwrap().into_iter().map(|t| t.id).collect();
        assert_eq!(ids, vec![b.id, other.id, a.id]);
    }

    #[test]
    fn reorder_tags_sets_new_order() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        let mut ids: Vec<_> = list_tags(&c).unwrap().into_iter().map(|t| t.id).collect();
        ids.reverse();
        reorder_tags(&c, &ids).unwrap();
        let after: Vec<_> = list_tags(&c).unwrap().into_iter().map(|t| t.id).collect();
        assert_eq!(after, ids);
    }

    #[test]
    fn period_swaps_reversed_dates_and_requires_title() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        let p = create_period(
            &c,
            PeriodInput {
                title: "연주 휴가".into(),
                start_date: "2026-12-17".into(),
                end_date: "2026-12-13".into(),
                tag_id: None,
            },
        )
        .unwrap();
        assert_eq!((p.start_date.as_str(), p.end_date.as_str()), ("2026-12-13", "2026-12-17"));
        let bad = PeriodInput { title: " ".into(), start_date: "2026-12-01".into(), end_date: "2026-12-02".into(), tag_id: None };
        assert!(create_period(&c, bad).is_err());
        delete_period(&c, &p.id).unwrap();
        assert!(list_periods(&c).unwrap().is_empty());
    }

    #[test]
    fn day_order_roundtrip_and_replace() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        set_day_order(&c, "2026-12-14", &["gcal:a".into(), "t1".into()]).unwrap();
        set_day_order(&c, "2026-12-14", &["t1".into(), "gcal:a".into()]).unwrap();
        set_day_order(&c, "2026-12-15", &["t2".into()]).unwrap();
        let orders = list_day_orders(&c).unwrap();
        assert_eq!(orders.len(), 2);
        assert_eq!(orders[0].ids, vec!["t1".to_string(), "gcal:a".to_string()]);
    }

    #[test]
    fn settings_roundtrip() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        assert!(get_settings(&c).unwrap().notifications_enabled);
        save_settings(&c, &Settings { notifications_enabled: false }).unwrap();
        assert!(!get_settings(&c).unwrap().notifications_enabled);
    }
}
