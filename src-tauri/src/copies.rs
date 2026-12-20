//! 프로젝트 하위 할 일을 달력으로 복사하기 (F-42~F-45)와, 복사본을 완료할 때 작업 기록에 자동으로 남기기 (F-46a/b)

use rusqlite::{params, Connection, OptionalExtension};

use crate::error::{AppError, AppResult};
use crate::models::{Task, TaskInput};
use crate::notes_links;
use crate::projects;
use crate::repo;

/// 자동 기록 줄 앞에 붙는 표시. 사용자가 손으로 쓴 줄과 구분된다 (F-46a)
pub const AUTO_NOTE_PREFIX: &str = "✅ ";

/// 하위 할 일을 그 날짜의 할 일로 복사한다. 제목은 같고, 태그는 프로젝트의 태그, 어느 프로젝트에서 왔는지 기억한다.
/// 원본은 그대로 두고, 같은 항목을 여러 날짜에 복사할 수 있다 (F-43).
pub fn copy_project_task(conn: &Connection, project_task_id: &str, date: &str) -> AppResult<Task> {
    let source = projects::get_project_task(conn, project_task_id)?;
    let project = projects::get_project(conn, &source.project_id)?;
    if repo::normalize_date(Some(date.to_string()))?.is_none() {
        return Err(AppError::Invalid("붙여넣을 날짜가 없습니다.".into()));
    }
    let task = repo::create_task(
        conn,
        TaskInput {
            title: source.title,
            description: String::new(),
            date: Some(date.to_string()),
            due_time: None,
            tag_id: project.tag_id,
        },
    )?;
    conn.execute("UPDATE tasks SET project_id = ?2 WHERE id = ?1", params![task.id, project.id])?;
    repo::get_task(conn, &task.id)
}

pub fn project_name(conn: &Connection, project_id: &str) -> AppResult<Option<String>> {
    Ok(conn
        .query_row("SELECT name FROM projects WHERE id = ?1", [project_id], |r| r.get(0))
        .optional()?)
}

/// 구글 일정 제목: 프로젝트에서 온 할 일은 `제목 (프로젝트 이름)` (F-45)
pub fn google_title(title: &str, project: Option<&str>) -> String {
    match project {
        Some(name) => format!("{title} ({name})"),
        None => title.to_string(),
    }
}

/// 구글에서 받은 제목에서 끝의 ` (프로젝트 이름)` 을 뗀다. 괄호가 지워졌으면 그대로 둔다.
pub fn strip_project(title: &str, project: Option<&str>) -> String {
    match project {
        Some(name) => title.strip_suffix(&format!(" ({name})")).unwrap_or(title).to_string(),
        None => title.to_string(),
    }
}

/// 그 프로젝트에서 복사한, 날짜 있는 할 일들. 프로젝트 이름이 바뀌거나 프로젝트가 지워지면 구글 제목을 다시 보낸다.
pub fn dated_copies(conn: &Connection, project_id: &str) -> AppResult<Vec<String>> {
    let mut stmt = conn.prepare("SELECT id FROM tasks WHERE project_id = ?1 AND date IS NOT NULL")?;
    let rows = stmt.query_map([project_id], |r| r.get::<_, String>(0))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// 복사본의 완료가 바뀌었을 때 작업 기록을 고친다 (F-46a, F-46b). `today` 는 체크한 날 (YYYY-MM-DD).
/// - 완료: `✅ 제목` 한 줄을 그날 기록 맨 끝에 붙인다. 그날 기록이 없으면 새로 만든다.
/// - 완료 취소: 붙였던 줄을 지운다. 사용자가 그 줄을 고쳤으면 그대로 둔다. 기록이 비면 기록도 지운다.
pub fn on_done_changed(conn: &Connection, task: &Task, done: bool, today: &str) -> AppResult<()> {
    let Some(project_id) = task.project_id.as_deref() else { return Ok(()) };
    let (note_id, line): (Option<String>, Option<String>) = conn.query_row(
        "SELECT auto_note_id, auto_note_line FROM tasks WHERE id = ?1",
        [&task.id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    if done {
        if note_id.is_some() {
            return Ok(()); // 이미 붙였다
        }
        let line = format!("{AUTO_NOTE_PREFIX}{}", task.title);
        let existing: Option<(String, String)> = conn
            .query_row(
                "SELECT id, body FROM project_notes WHERE project_id = ?1 AND date = ?2
                 ORDER BY created_at DESC LIMIT 1",
                params![project_id, today],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let note = match existing {
            Some((id, body)) => notes_links::update_project_note(conn, &id, today, &format!("{body}\n{line}"))?,
            None => notes_links::create_project_note(conn, project_id, today, &line)?,
        };
        conn.execute(
            "UPDATE tasks SET auto_note_id = ?2, auto_note_line = ?3 WHERE id = ?1",
            params![task.id, note.id, line],
        )?;
        return Ok(());
    }

    conn.execute("UPDATE tasks SET auto_note_id = NULL, auto_note_line = NULL WHERE id = ?1", [&task.id])?;
    let (Some(note_id), Some(line)) = (note_id, line) else { return Ok(()) };
    let found: Option<(String, String)> = conn
        .query_row("SELECT date, body FROM project_notes WHERE id = ?1", [&note_id], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    let Some((date, body)) = found else { return Ok(()) }; // 기록을 이미 지웠다
    let mut lines: Vec<&str> = body.split('\n').collect();
    let Some(pos) = lines.iter().rposition(|l| *l == line) else { return Ok(()) }; // 사용자가 고친 줄
    lines.remove(pos);
    let rest = lines.join("\n");
    if rest.trim().is_empty() {
        notes_links::delete_project_note(conn, &note_id)?;
    } else {
        notes_links::update_project_note(conn, &note_id, &date, &rest)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;
    use crate::models::ProjectInput;

    fn setup(conn: &Connection) -> (String, String) {
        let p = projects::create_project(
            conn,
            ProjectInput { name: "Ceph 프로젝트".into(), tag_id: None, goal: String::new(), deadline: None },
        )
        .unwrap();
        let t = projects::create_project_task(conn, &p.id, "뭐 구상하기").unwrap();
        (p.id, t.id)
    }

    fn notes(conn: &Connection, project_id: &str) -> Vec<(String, String)> {
        notes_links::list_project_notes(conn)
            .unwrap()
            .into_iter()
            .filter(|n| n.project_id == project_id)
            .map(|n| (n.date, n.body))
            .collect()
    }

    #[test]
    fn copy_keeps_source_and_remembers_project() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        let (pid, tid) = setup(&c);
        let a = copy_project_task(&c, &tid, "2026-12-23").unwrap();
        let b = copy_project_task(&c, &tid, "2026-12-24").unwrap();
        assert_eq!((a.title.as_str(), a.project_id.as_deref(), a.date.as_deref()), ("뭐 구상하기", Some(pid.as_str()), Some("2026-12-23")));
        assert_ne!(a.id, b.id);
        assert!(projects::get_project_task(&c, &tid).is_ok());
    }

    #[test]
    fn google_title_roundtrips() {
        let t = google_title("뭐 구상하기", Some("Ceph"));
        assert_eq!(t, "뭐 구상하기 (Ceph)");
        assert_eq!(strip_project(&t, Some("Ceph")), "뭐 구상하기");
        assert_eq!(strip_project("괄호 지움", Some("Ceph")), "괄호 지움");
        assert_eq!(strip_project("그냥 (Ceph)", None), "그냥 (Ceph)");
    }

    #[test]
    fn done_appends_line_and_undo_removes_it() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        let (pid, tid) = setup(&c);
        notes_links::create_project_note(&c, &pid, "2026-12-19", "OSD 붙임").unwrap();
        let t = copy_project_task(&c, &tid, "2026-12-18").unwrap();

        on_done_changed(&c, &t, true, "2026-12-19").unwrap();
        assert_eq!(notes(&c, &pid), vec![("2026-12-19".into(), "OSD 붙임\n✅ 뭐 구상하기".into())]);

        on_done_changed(&c, &t, false, "2026-12-19").unwrap();
        assert_eq!(notes(&c, &pid), vec![("2026-12-19".into(), "OSD 붙임".into())]);
    }

    #[test]
    fn done_without_note_creates_one_and_undo_deletes_it() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        let (pid, tid) = setup(&c);
        let t = copy_project_task(&c, &tid, "2026-12-18").unwrap();
        on_done_changed(&c, &t, true, "2026-12-19").unwrap();
        assert_eq!(notes(&c, &pid), vec![("2026-12-19".into(), "✅ 뭐 구상하기".into())]);
        on_done_changed(&c, &t, false, "2026-12-19").unwrap();
        assert!(notes(&c, &pid).is_empty());
    }

    #[test]
    fn edited_line_is_kept_on_undo() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        let (pid, tid) = setup(&c);
        let t = copy_project_task(&c, &tid, "2026-12-18").unwrap();
        on_done_changed(&c, &t, true, "2026-12-19").unwrap();
        let n = &notes_links::list_project_notes(&c).unwrap()[0];
        notes_links::update_project_note(&c, &n.id, &n.date, "✅ 뭐 구상하기 (생각보다 오래 걸림)").unwrap();
        on_done_changed(&c, &t, false, "2026-12-19").unwrap();
        assert_eq!(notes(&c, &pid), vec![("2026-12-19".into(), "✅ 뭐 구상하기 (생각보다 오래 걸림)".into())]);
    }

    #[test]
    fn plain_task_is_ignored() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        let t = repo::create_task(
            &c,
            TaskInput { title: "장보기".into(), description: String::new(), date: Some("2026-12-19".into()), due_time: None, tag_id: None },
        )
        .unwrap();
        on_done_changed(&c, &t, true, "2026-12-19").unwrap();
        assert!(notes_links::list_project_notes(&c).unwrap().is_empty());
    }

    #[test]
    fn deleting_project_keeps_copy() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        let (pid, tid) = setup(&c);
        let t = copy_project_task(&c, &tid, "2026-12-18").unwrap();
        projects::delete_project(&c, &pid).unwrap();
        assert_eq!(repo::get_task(&c, &t.id).unwrap().project_id, None);
    }
}
