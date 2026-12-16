//! 업무 방: 프로젝트 저장 (F-34~F-38)

use rusqlite::{params, Connection, OptionalExtension, Row};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{Project, ProjectInput};
use crate::repo::{normalize_date, normalize_tag_id, now};

const PROJECT_COLUMNS: &str =
    "id, name, tag_id, goal, status, deadline, sort_order, completed_at, created_at, updated_at";

fn row_to_project(r: &Row) -> rusqlite::Result<Project> {
    Ok(Project {
        id: r.get(0)?,
        name: r.get(1)?,
        tag_id: r.get(2)?,
        goal: r.get(3)?,
        status: r.get(4)?,
        deadline: r.get(5)?,
        sort_order: r.get(6)?,
        completed_at: r.get(7)?,
        created_at: r.get(8)?,
        updated_at: r.get(9)?,
    })
}

pub fn list_projects(conn: &Connection) -> AppResult<Vec<Project>> {
    let mut stmt = conn.prepare(&format!("SELECT {PROJECT_COLUMNS} FROM projects ORDER BY sort_order"))?;
    let rows = stmt.query_map([], row_to_project)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn get_project(conn: &Connection, id: &str) -> AppResult<Project> {
    conn.query_row(&format!("SELECT {PROJECT_COLUMNS} FROM projects WHERE id = ?1"), [id], row_to_project)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("프로젝트 {id}")))
}

fn normalize(conn: &Connection, input: ProjectInput) -> AppResult<(String, Option<String>, String, Option<String>)> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(AppError::Invalid("프로젝트 이름을 입력해 주세요.".into()));
    }
    let tag_id = normalize_tag_id(conn, input.tag_id)?;
    let deadline = normalize_date(input.deadline)?;
    Ok((name.to_string(), tag_id, input.goal.trim().to_string(), deadline))
}

pub fn create_project(conn: &Connection, input: ProjectInput) -> AppResult<Project> {
    let (name, tag_id, goal, deadline) = normalize(conn, input)?;
    let id = Uuid::new_v4().to_string();
    let next_order: i64 =
        conn.query_row("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM projects", [], |r| r.get(0))?;
    conn.execute(
        "INSERT INTO projects (id, name, tag_id, goal, deadline, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
        params![id, name, tag_id, goal, deadline, next_order, now()],
    )?;
    get_project(conn, &id)
}

pub fn update_project(conn: &Connection, id: &str, input: ProjectInput) -> AppResult<Project> {
    get_project(conn, id)?;
    let (name, tag_id, goal, deadline) = normalize(conn, input)?;
    conn.execute(
        "UPDATE projects SET name = ?2, tag_id = ?3, goal = ?4, deadline = ?5, updated_at = ?6 WHERE id = ?1",
        params![id, name, tag_id, goal, deadline, now()],
    )?;
    get_project(conn, id)
}

pub fn delete_project(conn: &Connection, id: &str) -> AppResult<()> {
    let n = conn.execute("DELETE FROM projects WHERE id = ?1", [id])?;
    if n == 0 {
        return Err(AppError::NotFound(format!("프로젝트 {id}")));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;

    fn input(name: &str) -> ProjectInput {
        ProjectInput { name: name.into(), tag_id: None, goal: String::new(), deadline: None }
    }

    #[test]
    fn create_requires_name_and_starts_active() {
        let db = Db::open_in_memory().unwrap();
        let conn = db.conn();
        assert!(matches!(create_project(&conn, input("  ")), Err(AppError::Invalid(_))));

        let p = create_project(
            &conn,
            ProjectInput {
                name: " Ceph 프로젝트 ".into(),
                tag_id: Some("tag-job".into()),
                goal: " 클러스터 구축 ".into(),
                deadline: Some("2027-01-31".into()),
            },
        )
        .unwrap();
        assert_eq!(p.name, "Ceph 프로젝트");
        assert_eq!(p.goal, "클러스터 구축");
        assert_eq!(p.status, "active");
        assert_eq!(p.deadline.as_deref(), Some("2027-01-31"));
    }

    #[test]
    fn list_keeps_creation_order_and_update_delete_work() {
        let db = Db::open_in_memory().unwrap();
        let conn = db.conn();
        let a = create_project(&conn, input("A")).unwrap();
        let b = create_project(&conn, input("B")).unwrap();
        assert_eq!(list_projects(&conn).unwrap().iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["A", "B"]);

        let a2 = update_project(&conn, &a.id, input("A2")).unwrap();
        assert_eq!(a2.name, "A2");
        assert_eq!(a2.sort_order, a.sort_order);

        delete_project(&conn, &b.id).unwrap();
        assert_eq!(list_projects(&conn).unwrap().len(), 1);
        assert!(matches!(delete_project(&conn, &b.id), Err(AppError::NotFound(_))));
    }

    #[test]
    fn deleting_tag_keeps_project_without_tag() {
        let db = Db::open_in_memory().unwrap();
        let conn = db.conn();
        let mut i = input("A");
        i.tag_id = Some("tag-job".into());
        let p = create_project(&conn, i).unwrap();
        crate::repo::delete_tag(&conn, "tag-job").unwrap();
        assert_eq!(get_project(&conn, &p.id).unwrap().tag_id, None);
    }
}
