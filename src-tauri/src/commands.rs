//! 화면(React)에서 `invoke` 로 부르는 Tauri 명령.
//!
//! 데이터가 바뀌면 `data-changed` 이벤트를 보내서, 열려 있는 창이 목록을 다시 불러오게 한다.
//! (백그라운드 동기화가 데이터를 바꿀 때도 같은 이벤트를 쓴다.)

use tauri::{AppHandle, Emitter, Manager, State};

use crate::db::Db;
use crate::error::{AppError, AppResult};
use crate::models::{
    DayOrder, GoogleEvent, GridItem, Period, PeriodInput, Project, ProjectInput, ProjectLink, ProjectNote, ProjectTask, Settings, Tag, TagInput, Task, TaskInput,
};
use crate::copies;
use crate::deadlines;
use crate::notes_links;
use crate::projects;
use crate::repo;
use crate::sync::{outbox, SyncHandle};

pub const DATA_CHANGED: &str = "data-changed";

pub fn notify_changed(app: &AppHandle) {
    let _ = app.emit(DATA_CHANGED, ());
}

#[tauri::command]
pub fn list_tasks(db: State<'_, Db>) -> AppResult<Vec<Task>> {
    repo::list_tasks(&db.conn())
}

/// 할 일 하나를 바꾸고, 같은 트랜잭션에서 구글로 보낼 변경을 outbox 에 쌓은 뒤 동기화 워커를 깨운다.
/// `f` 는 (바뀐 할 일의 ID, 바뀐 뒤 상태) 를 돌려준다. 삭제면 바뀐 뒤 상태는 None.
fn mutate_task<T>(
    app: &AppHandle,
    db: &Db,
    known_id: Option<&str>,
    f: impl FnOnce(&rusqlite::Connection) -> AppResult<(String, Option<Task>, T)>,
) -> AppResult<T> {
    let result = {
        let mut conn = db.conn();
        let tx = conn.transaction()?;
        let before = match known_id {
            Some(id) => repo::find_task(&tx, id)?,
            None => None,
        };
        let (id, after, result) = f(&tx)?;
        outbox::enqueue_change(&tx, &id, before.as_ref(), after.as_ref())?;
        tx.commit()?;
        result
    };
    notify_changed(app);
    app.state::<SyncHandle>().wake();
    Ok(result)
}

#[tauri::command]
pub fn create_task(app: AppHandle, db: State<'_, Db>, input: TaskInput) -> AppResult<Task> {
    mutate_task(&app, &db, None, |c| {
        let t = repo::create_task(c, input)?;
        Ok((t.id.clone(), Some(t.clone()), t))
    })
}

#[tauri::command]
pub fn update_task(app: AppHandle, db: State<'_, Db>, id: String, input: TaskInput) -> AppResult<Task> {
    mutate_task(&app, &db, Some(&id), |c| {
        let t = repo::update_task(c, &id, input)?;
        Ok((id.clone(), Some(t.clone()), t))
    })
}

#[tauri::command]
pub fn set_task_done(app: AppHandle, db: State<'_, Db>, id: String, done: bool) -> AppResult<Task> {
    mutate_task(&app, &db, Some(&id), |c| {
        let before = repo::get_task(c, &id)?;
        let t = repo::set_task_done(c, &id, done)?;
        if before.done != done {
            // 프로젝트에서 복사한 할 일이면 작업 기록에 자동으로 남기거나 지운다 (F-46a/b)
            let today = today();
            copies::on_done_changed(c, &t, done, &today)?;
        }
        Ok((id.clone(), Some(t.clone()), t))
    })
}

#[tauri::command]
pub fn set_task_date(app: AppHandle, db: State<'_, Db>, id: String, date: Option<String>) -> AppResult<Task> {
    mutate_task(&app, &db, Some(&id), |c| {
        let t = repo::set_task_date(c, &id, date)?;
        Ok((id.clone(), Some(t.clone()), t))
    })
}

#[tauri::command]
pub fn delete_task(app: AppHandle, db: State<'_, Db>, id: String) -> AppResult<()> {
    mutate_task(&app, &db, Some(&id), |c| {
        repo::delete_task(c, &id)?;
        Ok((id.clone(), None, ()))
    })
}

/// 하위 할 일을 달력의 그 날짜로 복사한다 (F-42, F-43). 날짜가 있으므로 구글에도 올라간다 (F-45)
#[tauri::command]
pub fn copy_project_task(app: AppHandle, db: State<'_, Db>, project_task_id: String, date: String) -> AppResult<Task> {
    mutate_task(&app, &db, None, |c| {
        let t = copies::copy_project_task(c, &project_task_id, &date)?;
        Ok((t.id.clone(), Some(t.clone()), t))
    })
}

/// 프로젝트 이름이 바뀌거나 프로젝트가 지워지면, 복사본의 구글 일정 제목 `제목 (프로젝트 이름)` 을 다시 보낸다
fn resend_copies(app: &AppHandle, ids: &[String]) -> AppResult<()> {
    if ids.is_empty() {
        return Ok(());
    }
    {
        let db = app.state::<Db>();
        let mut conn = db.conn();
        let tx = conn.transaction()?;
        for id in ids {
            outbox::enqueue(&tx, id, outbox::Op::Upsert)?;
        }
        tx.commit()?;
    }
    app.state::<SyncHandle>().wake();
    Ok(())
}

/// 같은 날짜(또는 언젠가 할 일의 같은 태그) 안에서 순서 바꾸기. 구글과는 상관없는 앱 안의 순서다.
#[tauri::command]
pub fn reorder_tasks(app: AppHandle, db: State<'_, Db>, ids: Vec<String>) -> AppResult<()> {
    {
        let mut conn = db.conn();
        let tx = conn.transaction()?;
        repo::reorder_tasks(&tx, &ids)?;
        tx.commit()?;
    }
    notify_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn list_day_orders(db: State<'_, Db>) -> AppResult<Vec<DayOrder>> {
    repo::list_day_orders(&db.conn())
}

/// 그날 체크리스트(할 일 + 구글 일정)의 순서. 앱 안에서만 쓰는 순서라 구글로는 보내지 않는다
#[tauri::command]
pub fn set_day_order(app: AppHandle, db: State<'_, Db>, date: String, ids: Vec<String>) -> AppResult<()> {
    {
        let mut conn = db.conn();
        let tx = conn.transaction()?;
        repo::set_day_order(&tx, &date, &ids)?;
        tx.commit()?;
    }
    notify_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn list_periods(db: State<'_, Db>) -> AppResult<Vec<Period>> {
    repo::list_periods(&db.conn())
}

#[tauri::command]
pub fn create_period(app: AppHandle, db: State<'_, Db>, input: PeriodInput) -> AppResult<Period> {
    let p = repo::create_period(&db.conn(), input)?;
    notify_changed(&app);
    Ok(p)
}

#[tauri::command]
pub fn update_period(app: AppHandle, db: State<'_, Db>, id: String, input: PeriodInput) -> AppResult<Period> {
    let p = repo::update_period(&db.conn(), &id, input)?;
    notify_changed(&app);
    Ok(p)
}

#[tauri::command]
pub fn delete_period(app: AppHandle, db: State<'_, Db>, id: String) -> AppResult<()> {
    repo::delete_period(&db.conn(), &id)?;
    notify_changed(&app);
    Ok(())
}

/// 오늘 날짜 (YYYY-MM-DD, 이 PC의 시간대)
fn today() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

// ───────────────────────── 업무 방 ─────────────────────────

#[tauri::command]
pub fn list_projects(db: State<'_, Db>) -> AppResult<Vec<Project>> {
    projects::list_projects(&db.conn())
}

#[tauri::command]
pub fn create_project(app: AppHandle, db: State<'_, Db>, input: ProjectInput) -> AppResult<Project> {
    let p = {
        let conn = db.conn();
        let p = projects::create_project(&conn, input)?;
        deadlines::sync_deadline_week(&conn, &p.id, &today())?;
        p
    };
    notify_changed(&app);
    Ok(p)
}

#[tauri::command]
pub fn update_project(app: AppHandle, db: State<'_, Db>, id: String, input: ProjectInput) -> AppResult<Project> {
    let (p, renamed) = {
        let conn = db.conn();
        let before = projects::get_project(&conn, &id)?;
        let p = projects::update_project(&conn, &id, input)?;
        deadlines::sync_deadline_week(&conn, &id, &today())?;
        let renamed = if before.name != p.name { copies::dated_copies(&conn, &id)? } else { Vec::new() };
        (p, renamed)
    };
    resend_copies(&app, &renamed)?;
    notify_changed(&app);
    Ok(p)
}

#[tauri::command]
pub fn set_project_memo(app: AppHandle, db: State<'_, Db>, id: String, memo: String) -> AppResult<Project> {
    let p = projects::set_project_memo(&db.conn(), &id, &memo)?;
    notify_changed(&app);
    Ok(p)
}

#[tauri::command]
pub fn set_project_status(app: AppHandle, db: State<'_, Db>, id: String, status: String) -> AppResult<Project> {
    let p = {
        let conn = db.conn();
        let p = projects::set_project_status(&conn, &id, &status)?;
        deadlines::sync_deadline_week(&conn, &id, &today())?;
        p
    };
    notify_changed(&app);
    Ok(p)
}

#[tauri::command]
pub fn set_project_layout(app: AppHandle, db: State<'_, Db>, items: Vec<GridItem>) -> AppResult<()> {
    {
        let mut conn = db.conn();
        let tx = conn.transaction()?;
        projects::set_project_layout(&tx, &items)?;
        tx.commit()?;
    }
    notify_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn delete_project(app: AppHandle, db: State<'_, Db>, id: String) -> AppResult<()> {
    // 복사본은 남고 프로젝트 연결만 끊긴다 (F-38). 구글 제목에서도 프로젝트 이름을 뗀다
    let copies = {
        let conn = db.conn();
        let ids = copies::dated_copies(&conn, &id)?;
        projects::delete_project(&conn, &id)?;
        ids
    };
    resend_copies(&app, &copies)?;
    notify_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn list_project_tasks(db: State<'_, Db>) -> AppResult<Vec<ProjectTask>> {
    projects::list_project_tasks(&db.conn())
}

#[tauri::command]
pub fn create_project_task(app: AppHandle, db: State<'_, Db>, project_id: String, title: String) -> AppResult<ProjectTask> {
    let t = projects::create_project_task(&db.conn(), &project_id, &title)?;
    notify_changed(&app);
    Ok(t)
}

#[tauri::command]
pub fn rename_project_task(app: AppHandle, db: State<'_, Db>, id: String, title: String) -> AppResult<ProjectTask> {
    let t = projects::rename_project_task(&db.conn(), &id, &title)?;
    notify_changed(&app);
    Ok(t)
}

#[tauri::command]
pub fn set_project_task_done(app: AppHandle, db: State<'_, Db>, id: String, done: bool) -> AppResult<ProjectTask> {
    let t = projects::set_project_task_done(&db.conn(), &id, done)?;
    notify_changed(&app);
    Ok(t)
}

#[tauri::command]
pub fn delete_project_task(app: AppHandle, db: State<'_, Db>, id: String) -> AppResult<()> {
    projects::delete_project_task(&db.conn(), &id)?;
    notify_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn reorder_project_tasks(app: AppHandle, db: State<'_, Db>, ids: Vec<String>) -> AppResult<()> {
    {
        let mut conn = db.conn();
        let tx = conn.transaction()?;
        projects::reorder_project_tasks(&tx, &ids)?;
        tx.commit()?;
    }
    notify_changed(&app);
    Ok(())
}

// ── 작업 기록 (F-46) ──

#[tauri::command]
pub fn list_project_notes(db: State<'_, Db>) -> AppResult<Vec<ProjectNote>> {
    notes_links::list_project_notes(&db.conn())
}

#[tauri::command]
pub fn create_project_note(
    app: AppHandle,
    db: State<'_, Db>,
    project_id: String,
    date: String,
    body: String,
) -> AppResult<ProjectNote> {
    let n = notes_links::create_project_note(&db.conn(), &project_id, &date, &body)?;
    notify_changed(&app);
    Ok(n)
}

#[tauri::command]
pub fn update_project_note(app: AppHandle, db: State<'_, Db>, id: String, date: String, body: String) -> AppResult<ProjectNote> {
    let n = notes_links::update_project_note(&db.conn(), &id, &date, &body)?;
    notify_changed(&app);
    Ok(n)
}

#[tauri::command]
pub fn delete_project_note(app: AppHandle, db: State<'_, Db>, id: String) -> AppResult<()> {
    notes_links::delete_project_note(&db.conn(), &id)?;
    notify_changed(&app);
    Ok(())
}

// ── 링크 모음 (F-49~F-51) ──

#[tauri::command]
pub fn list_project_links(db: State<'_, Db>) -> AppResult<Vec<ProjectLink>> {
    notes_links::list_project_links(&db.conn())
}

#[tauri::command]
pub fn create_project_link(
    app: AppHandle,
    db: State<'_, Db>,
    project_id: String,
    name: String,
    url: String,
) -> AppResult<ProjectLink> {
    let l = notes_links::create_project_link(&db.conn(), &project_id, &name, &url)?;
    notify_changed(&app);
    Ok(l)
}

#[tauri::command]
pub fn update_project_link(app: AppHandle, db: State<'_, Db>, id: String, name: String, url: String) -> AppResult<ProjectLink> {
    let l = notes_links::update_project_link(&db.conn(), &id, &name, &url)?;
    notify_changed(&app);
    Ok(l)
}

#[tauri::command]
pub fn delete_project_link(app: AppHandle, db: State<'_, Db>, id: String) -> AppResult<()> {
    notes_links::delete_project_link(&db.conn(), &id)?;
    notify_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn reorder_project_links(app: AppHandle, db: State<'_, Db>, ids: Vec<String>) -> AppResult<()> {
    {
        let mut conn = db.conn();
        let tx = conn.transaction()?;
        notes_links::reorder_project_links(&tx, &ids)?;
        tx.commit()?;
    }
    notify_changed(&app);
    Ok(())
}

/// 링크를 기본 브라우저로 연다 (F-51). http·https 주소만 연다
#[tauri::command]
pub fn open_link(app: AppHandle, url: String) -> AppResult<()> {
    use tauri_plugin_opener::OpenerExt;
    let url = notes_links::normalize_url(&url)?;
    app.opener().open_url(url, None::<&str>).map_err(|e| AppError::Other(e.to_string()))
}

/// 달력에 함께 보여줄 구글 캘린더 일정 (F-24)
#[tauri::command]
pub fn list_google_events(db: State<'_, Db>) -> AppResult<Vec<GoogleEvent>> {
    repo::list_google_events(&db.conn())
}

#[tauri::command]
pub fn list_tags(db: State<'_, Db>) -> AppResult<Vec<Tag>> {
    repo::list_tags(&db.conn())
}

#[tauri::command]
pub fn create_tag(app: AppHandle, db: State<'_, Db>, input: TagInput) -> AppResult<Tag> {
    let tag = repo::create_tag(&db.conn(), input)?;
    notify_changed(&app);
    Ok(tag)
}

#[tauri::command]
pub fn update_tag(app: AppHandle, db: State<'_, Db>, id: String, input: TagInput) -> AppResult<Tag> {
    let tag = repo::update_tag(&db.conn(), &id, input)?;
    notify_changed(&app);
    Ok(tag)
}

#[tauri::command]
pub fn delete_tag(app: AppHandle, db: State<'_, Db>, id: String) -> AppResult<()> {
    repo::delete_tag(&db.conn(), &id)?;
    notify_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn reorder_tags(app: AppHandle, db: State<'_, Db>, ids: Vec<String>) -> AppResult<()> {
    {
        let mut conn = db.conn();
        let tx = conn.transaction()?;
        repo::reorder_tags(&tx, &ids)?;
        tx.commit()?;
    }
    notify_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn get_settings(db: State<'_, Db>) -> AppResult<Settings> {
    repo::get_settings(&db.conn())
}

#[tauri::command]
pub fn save_settings(db: State<'_, Db>, settings: Settings) -> AppResult<Settings> {
    let conn = db.conn();
    repo::save_settings(&conn, &settings)?;
    repo::get_settings(&conn)
}

#[tauri::command]
pub fn get_autostart(app: AppHandle) -> AppResult<bool> {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().map_err(|e| AppError::Other(format!("자동 실행 상태 확인 실패: {e}")))
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> AppResult<bool> {
    use tauri_plugin_autostart::ManagerExt;
    let launcher = app.autolaunch();
    let result = if enabled { launcher.enable() } else { launcher.disable() };
    result.map_err(|e| AppError::Other(format!("자동 실행 설정 실패: {e}")))?;
    log::info!("Windows 시작 시 자동 실행: {enabled}");
    launcher.is_enabled().map_err(|e| AppError::Other(e.to_string()))
}
