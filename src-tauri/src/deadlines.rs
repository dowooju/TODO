//! 프로젝트 마감 주간 (F-52~F-55).
//!
//! 마감일이 있는 프로젝트마다 "<이름> 마감 주간" 기간 일정을 하나 둔다 (마감일 6일 전 ~ 마감일, 태그 색).
//! 프로젝트를 만들거나 고치거나 상태를 바꿀 때마다 `sync_deadline_week` 로 맞춘다.
//! 마감 주간은 periods.project_id 로 프로젝트에 묶이고, 달력에서는 고치거나 지울 수 없다.

use chrono::{Duration, NaiveDate};
use rusqlite::{params, Connection};
use uuid::Uuid;

use crate::error::AppResult;
use crate::projects::get_project;
use crate::repo::now;

/// 마감 주간의 시작 날짜: 마감일 6일 전 (마감일까지 7일)
fn week_start(deadline: &str) -> Option<String> {
    let d = NaiveDate::parse_from_str(deadline, "%Y-%m-%d").ok()?;
    Some((d - Duration::days(6)).format("%Y-%m-%d").to_string())
}

/// 프로젝트의 마감 주간을 지금 상태에 맞춘다. `today` 는 오늘 (YYYY-MM-DD).
/// - 진행 중·보류 + 마감일 있음: 마감 주간을 하나 만들거나 고친다 (이름·태그·날짜를 따라간다, F-53, F-54)
/// - 진행 중·보류 + 마감일 없음: 지운다 (F-54)
/// - 완료: 아직 끝나지 않은 마감 주간은 지우고, 이미 지난 것은 기록으로 남긴다 (F-55)
pub fn sync_deadline_week(conn: &Connection, project_id: &str, today: &str) -> AppResult<()> {
    let project = get_project(conn, project_id)?;
    if project.status == "done" {
        conn.execute("DELETE FROM periods WHERE project_id = ?1 AND end_date >= ?2", params![project_id, today])?;
        return Ok(());
    }
    let Some((deadline, start)) = project.deadline.as_deref().and_then(|d| Some((d.to_string(), week_start(d)?))) else {
        conn.execute("DELETE FROM periods WHERE project_id = ?1", [project_id])?;
        return Ok(());
    };
    let title = format!("{} 마감 주간", project.name);
    let mut stmt = conn.prepare("SELECT id FROM periods WHERE project_id = ?1 ORDER BY created_at")?;
    let ids: Vec<String> = stmt.query_map([project_id], |r| r.get(0))?.collect::<Result<_, _>>()?;
    match ids.split_first() {
        Some((keep, extra)) => {
            conn.execute(
                "UPDATE periods SET title = ?2, start_date = ?3, end_date = ?4, tag_id = ?5, updated_at = ?6 WHERE id = ?1",
                params![keep, title, start, deadline, project.tag_id, now()],
            )?;
            for id in extra {
                conn.execute("DELETE FROM periods WHERE id = ?1", [id])?;
            }
        }
        None => {
            conn.execute(
                "INSERT INTO periods (id, title, start_date, end_date, tag_id, project_id, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
                params![Uuid::new_v4().to_string(), title, start, deadline, project.tag_id, project_id, now()],
            )?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;
    use crate::models::{PeriodInput, ProjectInput};
    use crate::{projects, repo};

    fn input(name: &str, deadline: Option<&str>) -> ProjectInput {
        ProjectInput { name: name.into(), tag_id: Some("tag-job".into()), goal: String::new(), deadline: deadline.map(Into::into) }
    }

    fn weeks(conn: &Connection) -> Vec<(String, String, String, Option<String>)> {
        repo::list_periods(conn)
            .unwrap()
            .into_iter()
            .filter(|p| p.project_id.is_some())
            .map(|p| (p.title, p.start_date, p.end_date, p.tag_id))
            .collect()
    }

    fn ensure_tag(conn: &Connection) {
        conn.execute(
            "INSERT OR IGNORE INTO tags (id, name, color, sort_order) VALUES ('tag-job', '취업', 'sky', 1)",
            [],
        )
        .unwrap();
    }

    #[test]
    fn deadline_week_follows_the_project() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        ensure_tag(&c);
        let today = "2026-12-19";
        let p = projects::create_project(&c, input("Ceph 프로젝트", Some("2026-12-31"))).unwrap();
        sync_deadline_week(&c, &p.id, today).unwrap();
        assert_eq!(
            weeks(&c),
            vec![("Ceph 프로젝트 마감 주간".into(), "2026-12-25".into(), "2026-12-31".into(), Some("tag-job".into()))]
        );

        // 이름·마감일을 바꾸면 따라간다 (하나만 남는다)
        projects::update_project(&c, &p.id, input("Ceph", Some("2027-01-03"))).unwrap();
        sync_deadline_week(&c, &p.id, today).unwrap();
        assert_eq!(weeks(&c), vec![("Ceph 마감 주간".into(), "2026-12-28".into(), "2027-01-03".into(), Some("tag-job".into()))]);

        // 마감일을 지우면 지운다
        projects::update_project(&c, &p.id, input("Ceph", None)).unwrap();
        sync_deadline_week(&c, &p.id, today).unwrap();
        assert!(weeks(&c).is_empty());
    }

    #[test]
    fn completing_removes_upcoming_week_but_keeps_past_one() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        ensure_tag(&c);
        let upcoming = projects::create_project(&c, input("다가오는", Some("2026-12-31"))).unwrap();
        let past = projects::create_project(&c, input("지난", Some("2026-12-10"))).unwrap();
        for id in [&upcoming.id, &past.id] {
            sync_deadline_week(&c, id, "2026-12-19").unwrap();
            projects::set_project_status(&c, id, "done").unwrap();
            sync_deadline_week(&c, id, "2026-12-19").unwrap();
        }
        assert_eq!(weeks(&c).into_iter().map(|w| w.0).collect::<Vec<_>>(), vec!["지난 마감 주간"]);

        // 다시 진행 중으로 되돌리면 마감 주간이 다시 생긴다
        projects::set_project_status(&c, &upcoming.id, "active").unwrap();
        sync_deadline_week(&c, &upcoming.id, "2026-12-19").unwrap();
        assert_eq!(weeks(&c).len(), 2);

        // 프로젝트를 지우면 마감 주간도 지운다 (F-38)
        projects::delete_project(&c, &past.id).unwrap();
        assert_eq!(weeks(&c).into_iter().map(|w| w.0).collect::<Vec<_>>(), vec!["다가오는 마감 주간"]);
    }

    #[test]
    fn deadline_week_cannot_be_edited_on_the_calendar() {
        let db = Db::open_in_memory().unwrap();
        let c = db.conn();
        ensure_tag(&c);
        let p = projects::create_project(&c, input("Ceph", Some("2026-12-31"))).unwrap();
        sync_deadline_week(&c, &p.id, "2026-12-19").unwrap();
        let id = repo::list_periods(&c).unwrap()[0].id.clone();
        let edit = PeriodInput { title: "x".into(), start_date: "2026-12-01".into(), end_date: "2026-12-02".into(), tag_id: None };
        assert!(repo::update_period(&c, &id, edit).is_err());
        assert!(repo::delete_period(&c, &id).is_err());
        assert_eq!(weeks(&c).len(), 1);
    }
}
