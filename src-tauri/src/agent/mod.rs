use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentStepPlan {
    pub step_order: u32,
    pub title: String,
    pub status: String,
    pub tool_id: Option<String>,
    pub summary: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentTaskRecord {
    pub id: String,
    pub objective: String,
    pub status: String,
    pub model_used: String,
    pub steps: Vec<AgentStepPlan>,
}

pub fn create_initial_plan(objective: &str, model_used: &str) -> AgentTaskRecord {
    AgentTaskRecord {
        id: uuid::Uuid::new_v4().to_string(),
        objective: objective.to_string(),
        status: "running".to_string(),
        model_used: model_used.to_string(),
        steps: vec![
            AgentStepPlan {
                step_order: 1,
                title: "Analyze objective and workspace context".to_string(),
                status: "running".to_string(),
                tool_id: None,
                summary: None,
            },
            AgentStepPlan {
                step_order: 2,
                title: "Execute approved tools and observe results".to_string(),
                status: "pending".to_string(),
                tool_id: None,
                summary: None,
            },
            AgentStepPlan {
                step_order: 3,
                title: "Verify output and finalize summary".to_string(),
                status: "pending".to_string(),
                tool_id: None,
                summary: None,
            },
        ],
    }
}
