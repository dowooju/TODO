//! 업무 방: 프로젝트 (F-34~F-38), 메모 (F-63), 하위 할 일 (F-39~F-41)

use rusqlite::{params, Connection, OptionalExtension, Row};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{GridItem, Project, ProjectInput, ProjectTask};
use crate::repo::{normalize_date, normalize_tag_id, normalize_title, now};

const PROJECT_COLUMNS: &str = "id, name, tag_id, goal, memo, status, deadline, sort_order, completed_at, created_at, \
     updated_at, grid_x, grid_y, grid_w, grid_h";

/// 대시보드 격자의 가로 칸 수 (F-57)
pub const GRID_COLS: i64 = 6;
/// 카드 한 변의 최대 칸 수 (F-58)
pub const GRID_MAX_SPAN: i64 = 3;

fn row_to_project(r: &Row) -> rusqlite::Result<Project> {
    Ok(Project {
        id: r.get(0)?,
        name: r.get(1)?,
        tag_id: r.get(2)?,
        goal: r.get(3)?,
        memo: r.get(4)?,
        status: r.get(5)?,
        deadline: r.get(6)?,
        sort_order: r.get(7)?,
        completed_at: r.get(8)?,
        created_at: r.get(9)?,
        updated_at: r.get(10)?,
        grid_x: r.get(11)?,
        grid_y: r.get(12)?,
        grid_w: r.get(13)?,
        grid_h: r.get(14)?,
    })
}

#[derive(Clone, Copy)]
struct Rect {
    x: i64,
    y: i64,
    w: i64,
    h: i64,
}

impl Rect {
    fn overlaps(&self, o: &Rect) -> bool {
        self.x < o.x + o.w && o.x < self.x + self.w && self.y < o.y + o.h && o.y < self.y + self.h
    }
}

/// 대시보드에 놓인 카드(진행 중·보류)의 자리. `except` 는 빼고
fn occupied(conn: &Connection, except: Option<&str>) -> AppResult<Vec<Rect>> {
    let mut stmt = conn.prepare("SELECT id, grid_x, grid_y, grid_w, grid_h FROM projects WHERE status != 'done'")?;
    let rows = stmt.query_map([], |r| {
        Ok((r.get::<_, String>(0)?, Rect { x: r.get(1)?, y: r.get(2)?, w: r.get(3)?, h: r.get(4)? }))
    })?;
    let mut out = Vec::new();
    for row in rows {
        let (id, rect) = row?;
        if Some(id.as_str()) != except {
            out.push(rect);
        }
    }
    Ok(out)
}

/// 위에서부터, 왼쪽부터 처음 나오는 w×h 빈자리 (F-58, F-62)
fn first_fit(taken: &[Rect], w: i64, h: i64) -> (i64, i64) {
    let w = w.clamp(1, GRID_MAX_SPAN);
    let h = h.clamp(1, GRID_MAX_SPAN);
    for y in 0.. {
        for x in 0..=(GRID_COLS - w) {
            let r = Rect { x, y, w, h };
            if !taken.iter().any(|t| t.overlaps(&r)) {
                return (x, y);
            }
        }
    }
    unreachable!()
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
    // 새 프로젝트는 1x1 로, 처음 나오는 빈칸에 (F-58)
    let (x, y) = first_fit(&occupied(conn, None)?, 1, 1);
    conn.execute(
        "INSERT INTO projects (id, name, tag_id, goal, deadline, sort_order, created_at, updated_at,
                               grid_x, grid_y, grid_w, grid_h)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, ?8, ?9, 1, 1)",
        params![id, name, tag_id, goal, deadline, next_order, now(), x, y],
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

/// 메모 저장 (F-63). 앞뒤 공백도 그대로 둔다 (쓰는 중에 자동 저장되므로)
pub fn set_project_memo(conn: &Connection, id: &str, memo: &str) -> AppResult<Project> {
    get_project(conn, id)?;
    conn.execute(
        "UPDATE projects SET memo = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, memo, now()],
    )?;
    get_project(conn, id)
}

/// 상태 바꾸기 (F-36, F-37). 완료하면 보관함으로 가고 완료 시각을 남긴다. 되돌리면 지운다.
pub fn set_project_status(conn: &Connection, id: &str, status: &str) -> AppResult<Project> {
    if !matches!(status, "active" | "paused" | "done") {
        return Err(AppError::Invalid(format!("알 수 없는 상태입니다: {status}")));
    }
    let before = get_project(conn, id)?;
    if before.status == status {
        return Ok(before);
    }
    let ts = now();
    let completed_at = (status == "done").then(|| ts.clone());
    conn.execute(
        "UPDATE projects SET status = ?2, completed_at = ?3, updated_at = ?4 WHERE id = ?1",
        params![id, status, completed_at, ts],
    )?;
    // 보관함에서 되돌리면 원래 크기로, 처음 나오는 들어갈 수 있는 빈자리에 (F-62).
    // 진행 중 ↔ 보류는 자리를 그대로 둔다.
    if before.status == "done" {
        let (x, y) = first_fit(&occupied(conn, Some(id))?, before.grid_w, before.grid_h);
        conn.execute("UPDATE projects SET grid_x = ?2, grid_y = ?3 WHERE id = ?1", params![id, x, y])?;
    }
    get_project(conn, id)
}

/// 대시보드에서 옮기거나 크기를 바꾼 카드들의 새 자리 (F-59, F-60, F-62).
/// 겹침 밀어내기는 화면에서 계산해 바뀐 카드를 모두 보낸다.
pub fn set_project_layout(conn: &Connection, items: &[GridItem]) -> AppResult<()> {
    for it in items {
        let ok = (1..=GRID_MAX_SPAN).contains(&it.w)
            && (1..=GRID_MAX_SPAN).contains(&it.h)
            && it.x >= 0
            && it.y >= 0
            && it.x + it.w <= GRID_COLS;
        if !ok {
            return Err(AppError::Invalid(format!("카드 자리가 격자를 벗어났습니다: {} ({}, {}, {}x{})", it.id, it.x, it.y, it.w, it.h)));
        }
        let n = conn.execute(
            "UPDATE projects SET grid_x = ?2, grid_y = ?3, grid_w = ?4, grid_h = ?5 WHERE id = ?1",
            params![it.id, it.x, it.y, it.w, it.h],
        )?;
        if n == 0 {
            return Err(AppError::NotFound(format!("프로젝트 {}", it.id)));
        }
    }
    Ok(())
}

pub fn delete_project(conn: &Connection, id: &str) -> AppResult<()> {
    let n = conn.execute("DELETE FROM projects WHERE id = ?1", [id])?;
    if n == 0 {
        return Err(AppError::NotFound(format!("프로젝트 {id}")));
    }
    Ok(())
}

// ───────────────────────── 하위 할 일 ─────────────────────────

const PROJECT_TASK_COLUMNS: &str = "id, project_id, title, done, sort_order, created_at, updated_at";

fn row_to_project_task(r: &Row) -> rusqlite::Result<ProjectTask> {
    Ok(ProjectTask {
        id: r.get(0)?,
        project_id: r.get(1)?,
        title: r.get(2)?,
        done: r.get(3)?,
        sort_order: r.get(4)?,
        created_at: r.get(5)?,
        updated_at: r.get(6)?,
    })
}

/// 모든 프로젝트의 하위 할 일. 프로젝트별로 순서대로
pub fn list_project_tasks(conn: &Connection) -> AppResult<Vec<ProjectTask>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {PROJECT_TASK_COLUMNS} FROM project_tasks ORDER BY project_id, sort_order"
    ))?;
    let rows = stmt.query_map([], row_to_project_task)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn get_project_task(conn: &Connection, id: &str) -> AppResult<ProjectTask> {
    conn.query_row(
        &format!("SELECT {PROJECT_TASK_COLUMNS} FROM project_tasks WHERE id = ?1"),
        [id],
        row_to_project_task,
    )
    .optional()?
    .ok_or_else(|| AppError::NotFound(format!("하위 할 일 {id}")))
}

/// 새 하위 할 일은 프로젝트 목록의 맨 끝에 붙는다
pub fn create_project_task(conn: &Connection, project_id: &str, title: &str) -> AppResult<ProjectTask> {
    get_project(conn, project_id)?;
    let title = normalize_title(title)?;
    let id = Uuid::new_v4().to_string();
    let next_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM project_tasks WHERE project_id = ?1",
        [project_id],
        |r| r.get(0),
    )?;
    conn.execute(
        "INSERT INTO project_tasks (id, project_id, title, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
        params![id, project_id, title, next_order, now()],
    )?;
    get_project_task(conn, &id)
}

pub fn rename_project_task(conn: &Connection, id: &str, title: &str) -> AppResult<ProjectTask> {
    get_project_task(conn, id)?;
    let title = normalize_title(title)?;
    conn.execute(
        "UPDATE project_tasks SET title = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, title, now()],
    )?;
    get_project_task(conn, id)
}

/// 완료해도 순서는 그대로다 (체크리스트와 같은 규칙, F-10)
pub fn set_project_task_done(conn: &Connection, id: &str, done: bool) -> AppResult<ProjectTask> {
    get_project_task(conn, id)?;
    conn.execute(
        "UPDATE project_tasks SET done = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, done, now()],
    )?;
    get_project_task(conn, id)
}

pub fn delete_project_task(conn: &Connection, id: &str) -> AppResult<()> {
    let n = conn.execute("DELETE FROM project_tasks WHERE id = ?1", [id])?;
    if n == 0 {
        return Err(AppError::NotFound(format!("하위 할 일 {id}")));
    }
    Ok(())
}

/// 프로젝트 안의 순서 바꾸기. `ids` 순서대로 1, 2, 3... 을 매긴다
pub fn reorder_project_tasks(conn: &Connection, ids: &[String]) -> AppResult<()> {
    for (i, id) in ids.iter().enumerate() {
        conn.execute("UPDATE project_tasks SET sort_order = ?2 WHERE id = ?1", params![id, i as i64 + 1])?;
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

    #[test]
    fn memo_is_saved_and_kept_on_update() {
        let db = Db::open_in_memory().unwrap();
        let conn = db.conn();
        let p = create_project(&conn, input("A")).unwrap();
        assert_eq!(p.memo, "");
        set_project_memo(&conn, &p.id, "아이디어\n- 발표 자료는 드라이브에").unwrap();
        // 이름·태그를 고쳐도 메모는 그대로
        let p = update_project(&conn, &p.id, input("A2")).unwrap();
        assert_eq!(p.memo, "아이디어\n- 발표 자료는 드라이브에");
        assert!(matches!(set_project_memo(&conn, "없음", "x"), Err(AppError::NotFound(_))));
    }

    #[test]
    fn status_moves_between_dashboard_and_archive() {
        let db = Db::open_in_memory().unwrap();
        let conn = db.conn();
        let p = create_project(&conn, input("A")).unwrap();
        assert!(matches!(set_project_status(&conn, &p.id, "gone"), Err(AppError::Invalid(_))));

        let paused = set_project_status(&conn, &p.id, "paused").unwrap();
        assert_eq!(paused.status, "paused");
        assert_eq!(paused.completed_at, None);

        let done = set_project_status(&conn, &p.id, "done").unwrap();
        assert!(done.completed_at.is_some());
        // 같은 상태로 다시 바꿔도 완료 시각은 그대로
        assert_eq!(set_project_status(&conn, &p.id, "done").unwrap().completed_at, done.completed_at);

        let back = set_project_status(&conn, &p.id, "active").unwrap();
        assert_eq!(back.completed_at, None);
    }

    fn grid(p: &Project) -> (i64, i64, i64, i64) {
        (p.grid_x, p.grid_y, p.grid_w, p.grid_h)
    }

    #[test]
    fn new_projects_fill_first_empty_cell() {
        let db = Db::open_in_memory().unwrap();
        let conn = db.conn();
        let a = create_project(&conn, input("A")).unwrap();
        assert_eq!(grid(&a), (0, 0, 1, 1));
        // A 를 3x2 로 키우면 다음 카드는 그 오른쪽 빈칸에
        let item = |p: &Project, x, y, w, h| GridItem { id: p.id.clone(), x, y, w, h };
        set_project_layout(&conn, &[item(&a, 0, 0, 3, 2)]).unwrap();
        let b = create_project(&conn, input("B")).unwrap();
        assert_eq!(grid(&b), (3, 0, 1, 1));
        // 빈칸은 그대로 둘 수 있다 (F-60): B 를 아래로 옮기면 (3,0) 이 비고, 새 카드가 거기 들어간다
        set_project_layout(&conn, &[item(&b, 5, 4, 1, 1)]).unwrap();
        let c = create_project(&conn, input("C")).unwrap();
        assert_eq!(grid(&c), (3, 0, 1, 1));
        assert_eq!(grid(&get_project(&conn, &b.id).unwrap()), (5, 4, 1, 1));
    }

    #[test]
    fn layout_rejects_cards_outside_the_grid() {
        let db = Db::open_in_memory().unwrap();
        let conn = db.conn();
        let a = create_project(&conn, input("A")).unwrap();
        let bad = [(5, 0, 2, 1), (0, 0, 4, 1), (0, 0, 1, 0), (-1, 0, 1, 1), (0, -1, 1, 1)];
        for (x, y, w, h) in bad {
            let r = set_project_layout(&conn, &[GridItem { id: a.id.clone(), x, y, w, h }]);
            assert!(matches!(r, Err(AppError::Invalid(_))), "{x},{y},{w}x{h}");
        }
        let r = set_project_layout(&conn, &[GridItem { id: "없음".into(), x: 0, y: 0, w: 1, h: 1 }]);
        assert!(matches!(r, Err(AppError::NotFound(_))));
    }

    #[test]
    fn restored_project_keeps_size_and_takes_first_fitting_spot() {
        let db = Db::open_in_memory().unwrap();
        let conn = db.conn();
        let a = create_project(&conn, input("A")).unwrap();
        let item = |p: &Project, x, y, w, h| GridItem { id: p.id.clone(), x, y, w, h };
        set_project_layout(&conn, &[item(&a, 0, 0, 2, 2)]).unwrap();
        set_project_status(&conn, &a.id, "done").unwrap();
        // A 가 보관함에 있는 동안 B 가 (0,0) 을 차지
        let b = create_project(&conn, input("B")).unwrap();
        assert_eq!(grid(&b), (0, 0, 1, 1));
        let back = set_project_status(&conn, &a.id, "active").unwrap();
        assert_eq!(grid(&back), (1, 0, 2, 2));
        // 보류로 바꿔도 자리는 그대로 (F-62)
        assert_eq!(grid(&set_project_status(&conn, &a.id, "paused").unwrap()), (1, 0, 2, 2));
    }

    #[test]
    fn project_tasks_keep_order_and_follow_project() {
        let db = Db::open_in_memory().unwrap();
        let conn = db.conn();
        let p = create_project(&conn, input("A")).unwrap();
        let other = create_project(&conn, input("B")).unwrap();
        assert!(matches!(create_project_task(&conn, &p.id, " "), Err(AppError::Invalid(_))));
        assert!(matches!(create_project_task(&conn, "없음", "x"), Err(AppError::NotFound(_))));

        let a = create_project_task(&conn, &p.id, "구상").unwrap();
        let b = create_project_task(&conn, &p.id, "설치").unwrap();
        let c = create_project_task(&conn, &other.id, "다른 일").unwrap();
        assert_eq!(c.sort_order, 1);

        set_project_task_done(&conn, &a.id, true).unwrap();
        rename_project_task(&conn, &b.id, "OSD 설치").unwrap();
        reorder_project_tasks(&conn, &[b.id.clone(), a.id.clone()]).unwrap();
        let mine: Vec<_> = list_project_tasks(&conn).unwrap().into_iter().filter(|t| t.project_id == p.id).collect();
        assert_eq!(mine.iter().map(|t| t.title.as_str()).collect::<Vec<_>>(), ["OSD 설치", "구상"]);
        assert!(mine[1].done);

        // 프로젝트를 지우면 하위 할 일도 지워진다 (F-38)
        delete_project(&conn, &p.id).unwrap();
        let left = list_project_tasks(&conn).unwrap();
        assert_eq!(left.len(), 1);
        assert_eq!(left[0].id, c.id);
    }
}
