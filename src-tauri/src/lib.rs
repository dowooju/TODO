mod commands;
mod db;
mod deadlines;
mod error;
mod google;
mod models;
mod copies;
mod notes_links;
mod notifier;
mod projects;
mod repo;
mod sync;
mod tray;

use tauri::{Manager, RunEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind};

use crate::db::Db;
use crate::google::auth::GoogleAuth;

/// Windows 시작 시 자동 실행될 때 붙는 인자. 이때는 창 없이 트레이에서만 시작한다.
const AUTOSTART_ARG: &str = "--autostart";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        // 중복 실행 방지: 두 번째로 실행하면 새 프로세스는 바로 끝나고 기존 창을 앞으로 띄운다.
        // (동기화·알림 워커가 둘이 되어 같은 DB 에 동시에 쓰는 것을 막는다. 가장 먼저 등록해야 한다.)
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::show_main_window(app);
        }))
        // 로그: %LOCALAPPDATA%\<앱 ID>\logs, 1MB 씩 최대 5개 (약 5MB)
        .plugin(
            tauri_plugin_log::Builder::new()
                .targets([Target::new(TargetKind::LogDir { file_name: None }), Target::new(TargetKind::Stdout)])
                .level(log::LevelFilter::Info)
                .max_file_size(1_000_000)
                .rotation_strategy(RotationStrategy::KeepSome(4))
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        // Windows 시작 시 자동 실행 (레지스트리 HKCU\...\Run 에 등록, 관리자 권한 불필요)
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![AUTOSTART_ARG])))
        .setup(|app| {
            // %APPDATA%\<앱 ID>\todo.db — 업데이트·재설치해도 유지된다 (F-29)
            let db_path = app.path().app_data_dir()?.join("todo.db");
            let db = Db::open(&db_path)?;
            log::info!("DB 열림: {}", db_path.display());
            app.manage(db.clone());
            app.manage(GoogleAuth::default());

            init_autostart(app.handle(), &db);
            tray::setup_tray(app.handle())?;
            notifier::spawn(app.handle().clone(), db.clone());
            // 구글 동기화 워커: 앱 실행 시 바로 한 번 받고, 이후 5분마다 + 변경 즉시 (F-26)
            let sync = sync::spawn(app.handle().clone(), db);
            app.manage(sync);

            // 부팅 시 자동 실행이면 트레이에서 조용히 시작, 직접 실행이면 창을 띄운다
            if !std::env::args().any(|a| a == AUTOSTART_ARG) {
                tray::show_main_window(app.handle());
            } else {
                log::info!("자동 실행: 트레이에서 시작");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_tasks,
            commands::create_task,
            commands::update_task,
            commands::set_task_done,
            commands::set_task_date,
            commands::delete_task,
            commands::reorder_tasks,
            commands::copy_project_task,
            commands::list_day_orders,
            commands::set_day_order,
            commands::list_periods,
            commands::create_period,
            commands::update_period,
            commands::delete_period,
            commands::list_projects,
            commands::create_project,
            commands::update_project,
            commands::set_project_memo,
            commands::set_project_status,
            commands::set_project_layout,
            commands::delete_project,
            commands::list_project_tasks,
            commands::create_project_task,
            commands::rename_project_task,
            commands::set_project_task_done,
            commands::delete_project_task,
            commands::reorder_project_tasks,
            commands::list_project_notes,
            commands::create_project_note,
            commands::update_project_note,
            commands::delete_project_note,
            commands::list_project_links,
            commands::create_project_link,
            commands::update_project_link,
            commands::delete_project_link,
            commands::reorder_project_links,
            commands::open_link,
            commands::list_google_events,
            commands::list_tags,
            commands::create_tag,
            commands::update_tag,
            commands::delete_tag,
            commands::reorder_tags,
            commands::get_settings,
            commands::save_settings,
            commands::get_autostart,
            commands::set_autostart,
            google::google_status,
            google::google_login,
            google::google_logout,
            google::google_sync_now,
        ])
        .build(tauri::generate_context!())
        .expect("앱을 초기화하지 못했습니다");

    app.run(|_app, event| {
        // 창을 모두 닫아도(code 없음) 프로세스는 트레이에 남는다. 트레이 "종료" 는 exit(0) 이라 code 가 있다.
        if let RunEvent::ExitRequested { api, code: None, .. } = event {
            api.prevent_exit();
        }
    });
}

/// 자동 실행은 기본으로 켠다. 첫 실행 때 한 번만 켜고, 이후에는 사용자가 설정에서 바꾼 값을 존중한다.
fn init_autostart(app: &tauri::AppHandle, db: &Db) {
    // 개발 빌드(target\debug)가 부팅 때마다 뜨면 곤란하므로 설치본에서만 자동 등록한다
    if cfg!(debug_assertions) {
        return;
    }
    let conn = db.conn();
    if matches!(repo::get_setting(&conn, "autostart_initialized"), Ok(Some(_))) {
        return;
    }
    match app.autolaunch().enable() {
        Ok(()) => log::info!("Windows 시작 시 자동 실행 등록"),
        Err(e) => log::warn!("자동 실행 등록 실패: {e}"),
    }
    let _ = repo::put_setting(&conn, "autostart_initialized", "1");
}
