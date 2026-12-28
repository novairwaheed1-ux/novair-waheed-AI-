use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

pub const MODEL_GENERAL: &str = "sec-analyst:latest";
pub const MODEL_CODING: &str = "qwen3-coder:30b";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaModel {
    pub name: String,
    pub size: u64,
    pub digest: String,
    pub modified_at: String,
}

#[derive(Debug, Deserialize)]
struct OllamaTagsPayload {
    models: Option<Vec<OllamaRawModel>>,
}

#[derive(Debug, Deserialize)]
struct OllamaRawModel {
    name: String,
    size: Option<u64>,
    digest: Option<String>,
    modified_at: Option<String>,
}

#[derive(Debug, Deserialize)]
struct OllamaPsPayload {
    models: Option<Vec<OllamaRawPsModel>>,
}

#[derive(Debug, Deserialize)]
struct OllamaRawPsModel {
    name: String,
    size: Option<u64>,
    digest: Option<String>,
    expires_at: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeOllamaStatus {
    pub connected: bool,
    pub environment: String,
    pub status_label: String,
    pub base_url: String,
    pub version: Option<String>,
    pub available_models: Vec<OllamaModel>,
    pub running_models: Vec<OllamaModel>,
    pub sec_analyst_available: bool,
    pub qwen_coder_available: bool,
    pub error_code: Option<String>,
    pub error: Option<String>,
    pub hint: Option<String>,
    pub checked_at: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutingDecision {
    pub model_id: String,
    pub mode: String,
    pub reason: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeStreamEvent {
    pub stream_id: String,
    pub kind: String,
    pub token: Option<String>,
    pub full_text: Option<String>,
    pub model: Option<String>,
    pub error: Option<String>,
}

pub async fn probe_ollama(base_url: &str) -> NativeOllamaStatus {
    let clean_base = base_url.trim_end_matches('/').to_string();
    let checked_at = chrono::Utc::now().to_rfc3339();

    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(5))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return NativeOllamaStatus {
                connected: false,
                environment: "tauri_desktop".to_string(),
                status_label: "HTTP Client Error".to_string(),
                base_url: clean_base,
                version: None,
                available_models: vec![],
                running_models: vec![],
                sec_analyst_available: false,
                qwen_coder_available: false,
                error_code: Some("NETWORK_ERROR".to_string()),
                error: Some(e.to_string()),
                hint: Some("Check local network permissions in macOS System Settings.".to_string()),
                checked_at,
            }
        }
    };

    let tags_url = format!("{clean_base}/api/tags");
    let ps_url = format!("{clean_base}/api/ps");

    match client.get(&tags_url).send().await {
        Ok(resp) if resp.status().is_success() => match resp.json::<OllamaTagsPayload>().await {
            Ok(parsed) => {
                let available_models: Vec<OllamaModel> = parsed
                    .models
                    .unwrap_or_default()
                    .into_iter()
                    .map(|m| OllamaModel {
                        name: m.name,
                        size: m.size.unwrap_or(0),
                        digest: m.digest.unwrap_or_default(),
                        modified_at: m.modified_at.unwrap_or_default(),
                    })
                    .collect();

                let running_models: Vec<OllamaModel> = match client.get(&ps_url).send().await {
                    Ok(ps_resp) if ps_resp.status().is_success() => ps_resp
                        .json::<OllamaPsPayload>()
                        .await
                        .ok()
                        .and_then(|p| p.models)
                        .unwrap_or_default()
                        .into_iter()
                        .map(|m| OllamaModel {
                            name: m.name,
                            size: m.size.unwrap_or(0),
                            digest: m.digest.unwrap_or_default(),
                            modified_at: m.expires_at.unwrap_or_default(),
                        })
                        .collect(),
                    _ => vec![],
                };

                let sec_analyst_available = available_models
                    .iter()
                    .any(|m| m.name == MODEL_GENERAL || m.name.starts_with("sec-analyst"));
                let qwen_coder_available = available_models
                    .iter()
                    .any(|m| m.name == MODEL_CODING || m.name.starts_with("qwen3-coder"));

                let (status_label, error_code, error, hint) =
                    if !sec_analyst_available && !qwen_coder_available {
                        (
                            "Ollama Connected · Models Missing".to_string(),
                            Some("MODEL_NOT_FOUND".to_string()),
                            Some("Neither sec-analyst:latest nor qwen3-coder:30b was detected.".to_string()),
                            Some("Run `ollama list` in Terminal to verify installed models.".to_string()),
                        )
                    } else {
                        ("Ollama Ready".to_string(), None, None, None)
                    };

                NativeOllamaStatus {
                    connected: true,
                    environment: "tauri_desktop".to_string(),
                    status_label,
                    base_url: clean_base,
                    version: None,
                    available_models,
                    running_models,
                    sec_analyst_available,
                    qwen_coder_available,
                    error_code,
                    error,
                    hint,
                    checked_at,
                }
            }
            Err(e) => NativeOllamaStatus {
                connected: false,
                environment: "tauri_desktop".to_string(),
                status_label: "Malformed Ollama Response".to_string(),
                base_url: clean_base,
                version: None,
                available_models: vec![],
                running_models: vec![],
                sec_analyst_available: false,
                qwen_coder_available: false,
                error_code: Some("SERVER_ERROR".to_string()),
                error: Some(format!("Malformed Ollama tags payload: {e}")),
                hint: Some("Verify Ollama is updated on your Mac.".to_string()),
                checked_at,
            },
        },
        Ok(resp) => NativeOllamaStatus {
            connected: false,
            environment: "tauri_desktop".to_string(),
            status_label: format!("Ollama Error (HTTP {})", resp.status()),
            base_url: clean_base,
            version: None,
            available_models: vec![],
            running_models: vec![],
            sec_analyst_available: false,
            qwen_coder_available: false,
            error_code: Some("SERVER_ERROR".to_string()),
            error: Some(format!("Ollama returned HTTP {}", resp.status())),
            hint: Some("Check Ollama logs on your Mac.".to_string()),
            checked_at,
        },
        Err(e) => {
            let is_timeout = e.is_timeout();
            let is_connect = e.is_connect();
            NativeOllamaStatus {
                connected: false,
                environment: "tauri_desktop".to_string(),
                status_label: if is_timeout {
                    "Ollama Starting / Timeout".to_string()
                } else {
                    "Ollama Not Running".to_string()
                },
                base_url: clean_base.clone(),
                version: None,
                available_models: vec![],
                running_models: vec![],
                sec_analyst_available: false,
                qwen_coder_available: false,
                error_code: Some(if is_timeout {
                    "OLLAMA_TIMEOUT".to_string()
                } else if is_connect {
                    "OLLAMA_OFFLINE".to_string()
                } else {
                    "NETWORK_ERROR".to_string()
                }),
                error: Some(format!("Unable to connect to Ollama at {clean_base}: {e}")),
                hint: Some("Start Ollama on macOS (`ollama serve`) and click Retry Connection.".to_string()),
                checked_at,
            }
        }
    }
}

pub fn route_prompt(prompt: &str, mode: &str) -> RoutingDecision {
    match mode {
        "general" => RoutingDecision {
            model_id: MODEL_GENERAL.to_string(),
            mode: mode.to_string(),
            reason: "General Mode selected (sec-analyst:latest)".to_string(),
        },
        "coding" => RoutingDecision {
            model_id: MODEL_CODING.to_string(),
            mode: mode.to_string(),
            reason: "Coding Mode selected (qwen3-coder:30b)".to_string(),
        },
        _ => {
            let lower = prompt.to_lowercase();
            let coding_signals = [
                "code", "rust", "typescript", "swift", "python", "react", "tauri", "sqlite",
                "debug", "error", "compile", "function", "refactor", "git", "```",
            ];
            if coding_signals.iter().any(|kw| lower.contains(kw)) {
                RoutingDecision {
                    model_id: MODEL_CODING.to_string(),
                    mode: "auto".to_string(),
                    reason: "Auto-routed to qwen3-coder:30b (technical/coding intent)".to_string(),
                }
            } else {
                RoutingDecision {
                    model_id: MODEL_GENERAL.to_string(),
                    mode: "auto".to_string(),
                    reason: "Auto-routed to sec-analyst:latest (general reasoning)".to_string(),
                }
            }
        }
    }
}

/// Ensures two 30.5B models are not kept loaded concurrently.
pub async fn unload_model(base_url: &str, model_id: &str) -> Result<(), String> {
    let url = format!("{}/api/generate", base_url.trim_end_matches('/'));
    let client = reqwest::Client::new();
    client
        .post(&url)
        .json(&serde_json::json!({ "model": model_id, "keep_alive": 0 }))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub async fn stream_chat_native(
    app: &AppHandle,
    stream_id: &str,
    base_url: &str,
    model: &str,
    messages: Vec<NativeChatMessage>,
    temperature: f64,
    num_ctx: u32,
) -> Result<String, String> {
    let url = format!("{}/api/chat", base_url.trim_end_matches('/'));
    let client = reqwest::Client::new();
    let payload = serde_json::json!({
        "model": model,
        "messages": messages,
        "stream": true,
        "keep_alive": "10m",
        "options": {
            "temperature": temperature,
            "num_ctx": num_ctx
        }
    });

    let response = match client.post(&url).json(&payload).send().await {
        Ok(resp) => resp,
        Err(e) => {
            let err_msg = format!("Failed to reach Ollama at {base_url}: {e}");
            let _ = app.emit(
                "novair-ollama-stream",
                NativeStreamEvent {
                    stream_id: stream_id.to_string(),
                    kind: "error".to_string(),
                    token: None,
                    full_text: None,
                    model: Some(model.to_string()),
                    error: Some(err_msg.clone()),
                },
            );
            return Err(err_msg);
        }
    };

    if !response.status().is_success() {
        let err_msg = format!("Ollama returned HTTP {}", response.status());
        let _ = app.emit(
            "novair-ollama-stream",
            NativeStreamEvent {
                stream_id: stream_id.to_string(),
                kind: "error".to_string(),
                token: None,
                full_text: None,
                model: Some(model.to_string()),
                error: Some(err_msg.clone()),
            },
        );
        return Err(err_msg);
    }

    let mut stream = response.bytes_stream();
    let mut buffer = String::new();
    let mut full_text = String::new();
    let mut thinking_text = String::new();

    let process_line = |line: &str,
                        full_text: &mut String,
                        thinking_text: &mut String|
     -> Result<(), String> {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            return Ok(());
        }
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(trimmed) {
            if let Some(err) = val.get("error").and_then(|v| v.as_str()) {
                return Err(format!("Ollama error: {err}"));
            }
            if let Some(think) = val
                .get("message")
                .and_then(|m| m.get("thinking"))
                .and_then(|c| c.as_str())
            {
                if !think.is_empty() {
                    thinking_text.push_str(think);
                    let _ = app.emit(
                        "novair-ollama-stream",
                        NativeStreamEvent {
                            stream_id: stream_id.to_string(),
                            kind: "thinking".to_string(),
                            token: None,
                            full_text: None,
                            model: Some(model.to_string()),
                            error: None,
                        },
                    );
                }
            }
            if let Some(tok) = val
                .get("message")
                .and_then(|m| m.get("content"))
                .and_then(|c| c.as_str())
            {
                if !tok.is_empty() {
                    full_text.push_str(tok);
                    let _ = app.emit(
                        "novair-ollama-stream",
                        NativeStreamEvent {
                            stream_id: stream_id.to_string(),
                            kind: "token".to_string(),
                            token: Some(tok.to_string()),
                            full_text: Some(full_text.clone()),
                            model: Some(model.to_string()),
                            error: None,
                        },
                    );
                }
            }
        }
        Ok(())
    };

    while let Some(chunk_res) = stream.next().await {
        let bytes = match chunk_res {
            Ok(b) => b,
            Err(e) => {
                let err_msg = format!("Stream read error: {e}");
                let _ = app.emit(
                    "novair-ollama-stream",
                    NativeStreamEvent {
                        stream_id: stream_id.to_string(),
                        kind: "error".to_string(),
                        token: None,
                        full_text: Some(full_text.clone()),
                        model: Some(model.to_string()),
                        error: Some(err_msg.clone()),
                    },
                );
                return Err(err_msg);
            }
        };
        buffer.push_str(&String::from_utf8_lossy(&bytes));

        while let Some(pos) = buffer.find('\n') {
            let line = buffer[..pos].to_string();
            buffer.drain(..=pos);
            if let Err(err_msg) = process_line(&line, &mut full_text, &mut thinking_text) {
                let _ = app.emit(
                    "novair-ollama-stream",
                    NativeStreamEvent {
                        stream_id: stream_id.to_string(),
                        kind: "error".to_string(),
                        token: None,
                        full_text: Some(full_text.clone()),
                        model: Some(model.to_string()),
                        error: Some(err_msg.clone()),
                    },
                );
                return Err(err_msg);
            }
        }
    }

    if !buffer.trim().is_empty() {
        let tail = buffer.clone();
        if let Err(err_msg) = process_line(&tail, &mut full_text, &mut thinking_text) {
            let _ = app.emit(
                "novair-ollama-stream",
                NativeStreamEvent {
                    stream_id: stream_id.to_string(),
                    kind: "error".to_string(),
                    token: None,
                    full_text: Some(full_text.clone()),
                    model: Some(model.to_string()),
                    error: Some(err_msg.clone()),
                },
            );
            return Err(err_msg);
        }
    }

    if full_text.trim().is_empty() && !thinking_text.trim().is_empty() {
        full_text = thinking_text.trim().to_string();
        let _ = app.emit(
            "novair-ollama-stream",
            NativeStreamEvent {
                stream_id: stream_id.to_string(),
                kind: "token".to_string(),
                token: Some(full_text.clone()),
                full_text: Some(full_text.clone()),
                model: Some(model.to_string()),
                error: None,
            },
        );
    }

    let _ = app.emit(
        "novair-ollama-stream",
        NativeStreamEvent {
            stream_id: stream_id.to_string(),
            kind: "done".to_string(),
            token: None,
            full_text: Some(full_text.clone()),
            model: Some(model.to_string()),
            error: None,
        },
    );

    Ok(full_text)
}
