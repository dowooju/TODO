//! 업무 방: 작업 기록 (F-46, F-47)과 링크 모음 (F-49~F-51)

use rusqlite::{params, Connection, OptionalExtension, Row};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{ProjectLink, ProjectNote};
use crate::projects::get_project;
use crate::repo::{normalize_date, now};

// ───────────────────────── 작업 기록 ─────────────────────────

const NOTE_COLUMNS: &str = "id, project_id, date, body, created_at, updated_at";

fn row_to_note(r: &Row) -> rusqlite::Result<ProjectNote> {
    Ok(ProjectNote {
        id: r.get(0)?,
        project_id: r.get(1)?,
        date: r.get(2)?,
        body: r.get(3)?,
        created_at: r.get(4)?,
        updated_at: r.get(5)?,
    })
}

/// 모든 프로젝트의 작업 기록. 최신이 위 (날짜, 같은 날이면 나중에 쓴 것)
pub fn list_project_notes(conn: &Connection) -> AppResult<Vec<ProjectNote>> {
    let mut stmt =
        conn.prepare(&format!("SELECT {NOTE_COLUMNS} FROM project_notes ORDER BY date DESC, created_at DESC"))?;
    let rows = stmt.query_map([], row_to_note)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn get_note(conn: &Connection, id: &str) -> AppResult<ProjectNote> {
    conn.query_row(&format!("SELECT {NOTE_COLUMNS} FROM project_notes WHERE id = ?1"), [id], row_to_note)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("작업 기록 {id}")))
}

/// 날짜는 꼭 있어야 하고, 내용은 앞뒤 빈 줄만 걷어낸다 (줄 안의 들여쓰기는 그대로)
fn normalize_note(date: &str, body: &str) -> AppResult<(String, String)> {
    let date = normalize_date(Some(date.to_string()))?
        .ok_or_else(|| AppError::Invalid("작업 기록의 날짜를 골라 주세요.".into()))?;
    let body = body.trim_matches(|c| c == '\n' || c == '\r').trim_end();
    if body.trim().is_empty() {
        return Err(AppError::Invalid("작업 기록 내용을 입력해 주세요.".into()));
    }
    Ok((date, body.to_string()))
}

pub fn create_project_note(conn: &Connection, project_id: &str, date: &str, body: &str) -> AppResult<ProjectNote> {
    get_project(conn, project_id)?;
    let (date, body) = normalize_note(date, body)?;
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO project_notes (id, project_id, date, body, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
        params![id, project_id, date, body, now()],
    )?;
    get_note(conn, &id)
}

pub fn update_project_note(conn: &Connection, id: &str, date: &str, body: &str) -> AppResult<ProjectNote> {
    get_note(conn, id)?;
    let (date, body) = normalize_note(date, body)?;
    conn.execute(
        "UPDATE project_notes SET date = ?2, body = ?3, updated_at = ?4 WHERE id = ?1",
        params![id, date, body, now()],
    )?;
    get_note(conn, id)
}

pub fn delete_project_note(conn: &Connection, id: &str) -> AppResult<()> {
    if conn.execute("DELETE FROM project_notes WHERE id = ?1", [id])? == 0 {
        return Err(AppError::NotFound(format!("작업 기록 {id}")));
    }
    Ok(())
}

// ───────────────────────── 링크 모음 ─────────────────────────

const LINK_COLUMNS: &str = "id, project_id, name, url, sort_order, created_at, updated_at";

fn row_to_link(r: &Row) -> rusqlite::Result<ProjectLink> {
    Ok(ProjectLink {
        id: r.get(0)?,
        project_id: r.get(1)?,
        name: r.get(2)?,
        url: r.get(3)?,
        sort_order: r.get(4)?,
        created_at: r.get(5)?,
        updated_at: r.get(6)?,
    })
}

/// 모든 프로젝트의 링크. 프로젝트별로 순서대로
pub fn list_project_links(conn: &Connection) -> AppResult<Vec<ProjectLink>> {
    let mut stmt =
        conn.prepare(&format!("SELECT {LINK_COLUMNS} FROM project_links ORDER BY project_id, sort_order"))?;
    let rows = stmt.query_map([], row_to_link)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn get_link(conn: &Connection, id: &str) -> AppResult<ProjectLink> {
    conn.query_row(&format!("SELECT {LINK_COLUMNS} FROM project_links WHERE id = ?1"), [id], row_to_link)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("링크 {id}")))
}

/// 주소는 http:// 또는 https:// 로 시작하고 그 뒤에 무언가 있어야 한다 (F-49).
/// 브라우저로 여는 주소라서 다른 방식(file:, javascript: 등)은 받지 않는다.
pub fn normalize_url(url: &str) -> AppResult<String> {
    let url = url.trim();
    let lower = url.to_ascii_lowercase();
    let rest = lower.strip_prefix("https://").or_else(|| lower.strip_prefix("http://"));
    match rest {
        Some(r) if !r.is_empty() && !r.starts_with('/') && !url.chars().any(char::is_whitespace) => Ok(url.to_string()),
        _ => Err(AppError::Invalid("주소는 http:// 또는 https:// 로 시작해야 해요.".into())),
    }
}

pub fn create_project_link(conn: &Connection, project_id: &str, name: &str, url: &str) -> AppResult<ProjectLink> {
    get_project(conn, project_id)?;
    let url = normalize_url(url)?;
    let id = Uuid::new_v4().to_string();
    let next_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM project_links WHERE project_id = ?1",
        [project_id],
        |r| r.get(0),
    )?;
    conn.execute(
        "INSERT INTO project_links (id, project_id, name, url, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
        params![id, project_id, name.trim(), url, next_order, now()],
    )?;
    get_link(conn, &id)
}

pub fn update_project_link(conn: &Connection, id: &str, name: &str, url: &str) -> AppResult<ProjectLink> {
    get_link(conn, id)?;
    let url = normalize_url(url)?;
    conn.execute(
        "UPDATE project_links SET name = ?2, url = ?3, updated_at = ?4 WHERE id = ?1",
        params![id, name.trim(), url, now()],
    )?;
    get_link(conn, id)
}

pub fn delete_project_link(conn: &Connection, id: &str) -> AppResult<()> {
    if conn.execute("DELETE FROM project_links WHERE id = ?1", [id])? == 0 {
        return Err(AppError::NotFound(format!("링크 {id}")));
    }
    Ok(())
}

/// 프로젝트 안의 순서 바꾸기. `ids` 순서대로 1, 2, 3... 을 매긴다
pub fn reorder_project_links(conn: &Connection, ids: &[String]) -> AppResult<()> {
    for (i, id) in ids.iter().enumerate() {
        conn.execute("UPDATE project_links SET sort_order = ?2 WHERE id = ?1", params![id, i as i64 + 1])?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;
    use crate::models::ProjectInput;
    use crate::projects::{create_project, delete_project};

    fn project(conn: &Connection) -> String {
        create_project(conn, ProjectInput { name: "Ceph".into(), tag_id: None, goal: String::new(), deadline: None })
            .unwrap()
            .id
    }

    #[test]
    fn notes_are_newest_first_and_validated() {
        let db = Db::open_in_memory().unwrap();
        let conn = db.conn();
        let p = project(&conn);
        assert!(matches!(create_project_note(&conn, &p, "2026-12-01", " \n "), Err(AppError::Invalid(_))));
        assert!(matches!(create_project_note(&conn, &p, "", "x"), Err(AppError::Invalid(_))));
        assert!(matches!(create_project_note(&conn, "없음", "2026-12-01", "x"), Err(AppError::NotFound(_))));

        let old = create_project_note(&conn, &p, "2026-12-01", "\nOSD 3개 붙임\n  - 다음엔 CRUSH map\n\n").unwrap();
        assert_eq!(old.body, "OSD 3개 붙임\n  - 다음엔 CRUSH map");
        let new = create_project_note(&conn, &p, "2026-12-10", "구상").unwrap();
        let list = list_project_notes(&conn).unwrap();
        assert_eq!(list.iter().map(|n| n.id.as_str()).collect::<Vec<_>>(), [new.id.as_str(), old.id.as_str()]);

        // 날짜를 바꾸면 순서도 바뀐다
        update_project_note(&conn, &old.id, "2026-12-15", "OSD 3개 붙임").unwrap();
        assert_eq!(list_project_notes(&conn).unwrap()[0].id, old.id);
        delete_project_note(&conn, &new.id).unwrap();
        assert!(matches!(delete_project_note(&conn, &new.id), Err(AppError::NotFound(_))));
    }

    #[test]
    fn links_accept_only_http_and_keep_order() {
        let db = Db::open_in_memory().unwrap();
        let conn = db.conn();
        let p = project(&conn);
        for bad in ["", "github.com/x", "ftp://x", "javascript:alert(1)", "file:///C:/x", "https://", "https:///x", "https://a b"] {
            assert!(matches!(create_project_link(&conn, &p, "", bad), Err(AppError::Invalid(_))), "{bad}");
        }
        let a = create_project_link(&conn, &p, " repo ", " https://github.com/me/ceph ").unwrap();
        assert_eq!((a.name.as_str(), a.url.as_str()), ("repo", "https://github.com/me/ceph"));
        let b = create_project_link(&conn, &p, "", "HTTP://drive.google.com/x").unwrap();
        assert_eq!(b.sort_order, 2);

        reorder_project_links(&conn, &[b.id.clone(), a.id.clone()]).unwrap();
        assert_eq!(list_project_links(&conn).unwrap()[0].id, b.id);
        let b2 = update_project_link(&conn, &b.id, "드라이브", "https://drive.google.com/y").unwrap();
        assert_eq!(b2.name, "드라이브");
        delete_project_link(&conn, &a.id).unwrap();
        assert_eq!(list_project_links(&conn).unwrap().len(), 1);
    }

    #[test]
    fn deleting_project_removes_notes_and_links() {
        let db = Db::open_in_memory().unwrap();
        let conn = db.conn();
        let p = project(&conn);
        create_project_note(&conn, &p, "2026-12-01", "x").unwrap();
        create_project_link(&conn, &p, "", "https://x.com").unwrap();
        delete_project(&conn, &p).unwrap();
        assert!(list_project_notes(&conn).unwrap().is_empty());
        assert!(list_project_links(&conn).unwrap().is_empty());
    }
}
