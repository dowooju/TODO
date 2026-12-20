use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub title: String,
    pub description: String,
    /// YYYY-MM-DD. 없으면 "언젠가 할 일"
    pub date: Option<String>,
    /// HH:MM
    pub due_time: Option<String>,
    pub tag_id: Option<String>,
    pub done: bool,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
    /// 프로젝트에서 복사해 온 할 일이면 그 프로젝트 (F-43)
    pub project_id: Option<String>,
}

/// 할 일 추가/수정 시 화면에서 보내는 값 (F-7: 제목만 필수)
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskInput {
    pub title: String,
    #[serde(default)]
    pub description: String,
    pub date: Option<String>,
    pub due_time: Option<String>,
    pub tag_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: String,
    pub name: String,
    /// 팔레트 키 (purple, yellow, sky, orange, green, pink, teal, gray)
    pub color: String,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TagInput {
    pub name: String,
    pub color: String,
}

/// 달력에 함께 보여주는 구글 캘린더 일정 (읽기 전용, F-24)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GoogleEvent {
    pub id: String,
    pub summary: String,
    pub start_date: String,
    /// 이 날짜까지 포함
    pub end_date: String,
    pub start_time: Option<String>,
    pub end_time: Option<String>,
    pub html_link: Option<String>,
}

/// 어떤 날짜의 체크리스트 순서 (할 일 ID / "gcal:" + 구글 일정 ID)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DayOrder {
    pub date: String,
    pub ids: Vec<String>,
}

/// 기간 일정: 월간 달력에서 날짜 밑에 선으로 표시하는 여러 날짜 일정
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Period {
    pub id: String,
    pub title: String,
    pub start_date: String,
    /// 이 날짜까지 포함
    pub end_date: String,
    pub tag_id: Option<String>,
    /// 프로젝트 마감 주간이면 그 프로젝트 (F-53). 달력에서 고치거나 지울 수 없다
    pub project_id: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PeriodInput {
    pub title: String,
    pub start_date: String,
    pub end_date: String,
    pub tag_id: Option<String>,
}

/// 업무 방의 프로젝트 (F-34)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub name: String,
    pub tag_id: Option<String>,
    /// 한 줄 목표
    pub goal: String,
    /// 자유 메모 (F-63)
    pub memo: String,
    /// active(진행 중) / paused(보류) / done(완료, 보관함)
    pub status: String,
    /// YYYY-MM-DD
    pub deadline: Option<String>,
    pub sort_order: i64,
    pub completed_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    /// 대시보드 격자 위치·크기 (F-57~F-62). 가로 6칸, 크기는 1~3칸
    pub grid_x: i64,
    pub grid_y: i64,
    pub grid_w: i64,
    pub grid_h: i64,
}

/// 대시보드에서 옮기거나 크기를 바꾼 카드 하나의 자리
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GridItem {
    pub id: String,
    pub x: i64,
    pub y: i64,
    pub w: i64,
    pub h: i64,
}

/// 프로젝트 추가/수정 시 화면에서 보내는 값 (이름만 필수)
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectInput {
    pub name: String,
    pub tag_id: Option<String>,
    #[serde(default)]
    pub goal: String,
    pub deadline: Option<String>,
}

/// 프로젝트의 하위 할 일 (F-39). 날짜·시간이 없다
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectTask {
    pub id: String,
    pub project_id: String,
    pub title: String,
    pub done: bool,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

/// 프로젝트의 작업 기록 한 개 (F-46)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectNote {
    pub id: String,
    pub project_id: String,
    /// YYYY-MM-DD
    pub date: String,
    pub body: String,
    pub created_at: String,
    pub updated_at: String,
}

/// 프로젝트의 링크 한 개 (F-49)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectLink {
    pub id: String,
    pub project_id: String,
    /// 비어 있으면 화면에서 주소를 보여준다
    pub name: String,
    pub url: String,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// 마감 알림 전체 켜기/끄기 (F-20)
    pub notifications_enabled: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self { notifications_enabled: true }
    }
}
