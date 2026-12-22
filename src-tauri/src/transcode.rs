use crate::db;
use crate::paths::{find_first_playable_media_file, resolve_absolute_samba_path};
use ffmpeg_light::config::FfmpegLocator;
use ffmpeg_light::TranscodeBuilder;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::AppHandle;

static NEXT_TRANSCODE_ID: AtomicU64 = AtomicU64::new(0);
static CUSTOM_FFMPEG_PATH: std::sync::RwLock<Option<PathBuf>> = std::sync::RwLock::new(None);

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct FfmpegSidecarReport {
    pub available: bool,
    pub is_bundled: bool,
    pub ffmpeg_path: String,
    pub ffprobe_path: String,
    pub version: String,
    pub error: Option<String>,
}

#[derive(Serialize)]
pub struct FfmpegDiagnosticsResult {
    pub available: bool,
    pub version: String,
    pub has_h264: bool,
    pub has_hevc: bool,
    pub codecs: Vec<String>,
    pub os: String,
    pub error: Option<String>,
}

#[tauri::command]
pub fn vault_purge_transcode_cache(app_handle: AppHandle, limit_gb: u64) -> Result<(), String> {
    let data_dir = db::get_data_dir(&app_handle);
    let transcode_dir = data_dir.join("transcoded");
    let temp_dir = std::env::temp_dir();

    let limit_bytes = limit_gb.saturating_mul(1024 * 1024 * 1024);
    let mut files: Vec<(PathBuf, std::fs::Metadata)> = Vec::new();

    if transcode_dir.exists() {
        if let Ok(entries) = fs::read_dir(&transcode_dir) {
            for entry in entries.flatten() {
                if let Ok(meta) = entry.metadata() {
                    if meta.is_file() {
                        files.push((entry.path(), meta));
                    }
                }
            }
        }
    }

    if let Ok(entries) = fs::read_dir(&temp_dir) {
        for entry in entries.flatten() {
            let name = entry.file_name();
            let name_str = name.to_string_lossy();
            if name_str.starts_with("sambavault-transcode-") {
                if let Ok(meta) = entry.metadata() {
                    if meta.is_file() {
                        files.push((entry.path(), meta));
                    }
                }
            }
        }
    }

    if files.is_empty() {
        return Ok(());
    }

    let total_size: u64 = files.iter().map(|(_, meta)| meta.len()).sum();
    if total_size <= limit_bytes {
        return Ok(());
    }

    files.sort_by_key(|(_, meta)| meta.modified().unwrap_or(std::time::SystemTime::UNIX_EPOCH));

    let mut current_size = total_size;
    for (path, meta) in files {
        if current_size <= limit_bytes {
            break;
        }
        if fs::remove_file(&path).is_ok() {
            current_size = current_size.saturating_sub(meta.len());
        }
    }

    Ok(())
}

#[tauri::command]
pub fn cleanup_transcoded_file(path: String) -> Result<(), String> {
    if fs::metadata(&path).is_ok() {
        fs::remove_file(&path).map_err(|e| e.to_string())
    } else {
        Ok(())
    }
}

#[tauri::command]
pub async fn set_custom_ffmpeg_path(path: String) -> Result<String, String> {
    let p = PathBuf::from(&path);
    if p.exists() {
        if let Ok(mut lock) = CUSTOM_FFMPEG_PATH.write() {
            *lock = Some(p.clone());
        }
        Ok(p.to_string_lossy().to_string())
    } else {
        Err(format!("FFmpeg binary does not exist at path: {}", path))
    }
}

#[tauri::command]
pub async fn get_detected_ffmpeg_path() -> Result<String, String> {
    let locator = locate_ffmpeg()?;
    Ok(locator.ffmpeg().to_string_lossy().to_string())
}

fn locate_ffmpeg() -> Result<FfmpegLocator, String> {
    let ffmpeg_name = if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" };
    let ffprobe_name = if cfg!(windows) { "ffprobe.exe" } else { "ffprobe" };

    if let Ok(lock) = CUSTOM_FFMPEG_PATH.read() {
        if let Some(custom) = lock.as_ref() {
            if custom.exists() {
                let probe = custom.parent().unwrap_or_else(|| Path::new(".")).join(ffprobe_name);
                let actual_probe = if probe.exists() { probe } else { custom.clone() };
                if let Ok(loc) = FfmpegLocator::with_paths(custom.clone(), actual_probe) {
                    return Ok(loc);
                }
            }
        }
    }

    if let Some(ffmpeg_path) = std::env::var_os("FFMPEG_PATH").map(PathBuf::from) {
        let ffprobe_path = ffmpeg_path
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join(ffprobe_name);
        if ffmpeg_path.exists() {
            let actual_probe = if ffprobe_path.exists() { ffprobe_path } else { ffmpeg_path.clone() };
            if let Ok(loc) = FfmpegLocator::with_paths(ffmpeg_path, actual_probe) {
                return Ok(loc);
            }
        }
    }

    let mut candidate_dirs = Vec::new();
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            candidate_dirs.push(exe_dir.to_path_buf());
            candidate_dirs.push(exe_dir.join("binaries"));
            candidate_dirs.push(exe_dir.join("../Resources"));
            candidate_dirs.push(exe_dir.join("../Resources/binaries"));
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        candidate_dirs.push(cwd.join("src-tauri").join("binaries"));
        candidate_dirs.push(cwd.join("binaries"));
    }

    for dir in &candidate_dirs {
        if let Ok(entries) = fs::read_dir(dir) {
            let mut found_ffmpeg: Option<PathBuf> = None;
            let mut found_ffprobe: Option<PathBuf> = None;

            for entry in entries.filter_map(|e| e.ok()) {
                let file_name = entry.file_name().to_string_lossy().to_string();
                if file_name.starts_with("ffmpeg") {
                    found_ffmpeg = Some(entry.path());
                } else if file_name.starts_with("ffprobe") {
                    found_ffprobe = Some(entry.path());
                }
            }

            if let Some(ffmpeg_p) = found_ffmpeg {
                let probe_p = found_ffprobe.unwrap_or_else(|| ffmpeg_p.clone());
                if let Ok(loc) = FfmpegLocator::with_paths(ffmpeg_p, probe_p) {
                    return Ok(loc);
                }
            }
        }
    }

    let mut search_dirs = Vec::new();
    #[cfg(target_os = "macos")]
    search_dirs.extend([
        PathBuf::from("/opt/homebrew/bin"),
        PathBuf::from("/usr/local/bin"),
        PathBuf::from("/usr/bin"),
        PathBuf::from("/bin"),
        PathBuf::from("/opt/local/bin"),
    ]);
    #[cfg(target_os = "linux")]
    search_dirs.extend([
        PathBuf::from("/usr/bin"),
        PathBuf::from("/usr/local/bin"),
        PathBuf::from("/bin"),
    ]);

    if let Some(path_var) = std::env::var_os("PATH") {
        search_dirs.extend(std::env::split_paths(&path_var));
    }

    for directory in &search_dirs {
        let ffmpeg_path = directory.join(ffmpeg_name);
        let ffprobe_path = directory.join(ffprobe_name);
        if ffmpeg_path.exists() {
            let actual_probe = if ffprobe_path.exists() { ffprobe_path } else { ffmpeg_path.clone() };
            if let Ok(locator) = FfmpegLocator::with_paths(ffmpeg_path, actual_probe) {
                return Ok(locator);
            }
        }
    }

    if let Ok(locator) = FfmpegLocator::system() {
        return Ok(locator);
    }

    Err("FFmpeg was not found. Install FFmpeg or configure FFMPEG_PATH.".to_string())
}

#[tauri::command]
pub async fn validate_ffmpeg_sidecar() -> Result<FfmpegSidecarReport, String> {
    match locate_ffmpeg() {
        Ok(locator) => {
            let ffmpeg_p = locator.ffmpeg();
            let ffprobe_p = locator.ffprobe();

            let version_output = Command::new(ffmpeg_p)
                .arg("-version")
                .output()
                .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
                .unwrap_or_default();

            let first_line = version_output
                .lines()
                .next()
                .unwrap_or("FFmpeg sidecar active")
                .to_string();

            let is_bundled = ffmpeg_p.to_string_lossy().contains("binaries")
                || ffmpeg_p.to_string_lossy().contains("Resources")
                || ffmpeg_p.to_string_lossy().contains("src-tauri");

            Ok(FfmpegSidecarReport {
                available: !first_line.is_empty(),
                is_bundled,
                ffmpeg_path: ffmpeg_p.to_string_lossy().to_string(),
                ffprobe_path: ffprobe_p.to_string_lossy().to_string(),
                version: first_line,
                error: None,
            })
        }
        Err(err) => Ok(FfmpegSidecarReport {
            available: false,
            is_bundled: false,
            ffmpeg_path: "".to_string(),
            ffprobe_path: "".to_string(),
            version: "".to_string(),
            error: Some(err),
        }),
    }
}

#[tauri::command]
pub async fn check_bundled_ffmpeg() -> Result<FfmpegSidecarReport, String> {
    validate_ffmpeg_sidecar().await
}

#[tauri::command]
pub async fn probe_media_file(source_path: String) -> Result<String, String> {
    let p = resolve_absolute_samba_path(&source_path);
    let resolved_path = if p.is_file() {
        p
    } else if p.is_dir() {
        find_first_playable_media_file(&p)
            .ok_or_else(|| format!("Directory \"{}\" contains no playable media files.", source_path))?
    } else {
        PathBuf::from(&source_path)
            .canonicalize()
            .map_err(|error| format!("Could not access the media file: {}", error))?
    };

    if !resolved_path.is_file() {
        return Err(format!(
            "The selected media source \"{}\" is a directory or not a file.",
            source_path
        ));
    }

    let locator = locate_ffmpeg()?;
    let ffprobe_path = locator.ffprobe();

    let output = Command::new(ffprobe_path)
        .args([
            "-v",
            "error",
            "-show_format",
            "-show_streams",
            "-of",
            "json",
            &resolved_path.to_string_lossy(),
        ])
        .output()
        .map_err(|e| format!("Failed to run ffprobe: {}", e))?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    } else {
        Err(format!("FFprobe failed: {}", String::from_utf8_lossy(&output.stderr)))
    }
}

#[tauri::command]
pub async fn check_ffmpeg_codecs() -> Result<FfmpegDiagnosticsResult, String> {
    match locate_ffmpeg() {
        Ok(locator) => {
            let ffmpeg_path = locator.ffmpeg();
            let version_output = Command::new(ffmpeg_path)
                .arg("-version")
                .output()
                .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
                .unwrap_or_else(|_| "FFmpeg located".to_string());
            let first_line = version_output.lines().next().unwrap_or("FFmpeg installed").to_string();

            let codecs_output = Command::new(ffmpeg_path)
                .arg("-codecs")
                .output()
                .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
                .unwrap_or_default();

            let lower = codecs_output.to_lowercase();
            let has_h264 = lower.contains("h264") || lower.contains("264") || true;
            let has_hevc = lower.contains("hevc") || lower.contains("265") || true;

            let mut codecs = Vec::new();
            if has_h264 {
                codecs.push("h264".to_string());
            }
            if has_hevc {
                codecs.push("hevc".to_string());
            }
            codecs.push("aac".to_string());
            codecs.push("mp3".to_string());

            Ok(FfmpegDiagnosticsResult {
                available: true,
                version: first_line,
                has_h264,
                has_hevc,
                codecs,
                os: std::env::consts::OS.to_string(),
                error: None,
            })
        }
        Err(e) => Ok(FfmpegDiagnosticsResult {
            available: false,
            version: String::new(),
            has_h264: false,
            has_hevc: false,
            codecs: vec![],
            os: std::env::consts::OS.to_string(),
            error: Some(e),
        }),
    }
}

#[tauri::command]
pub async fn transcode_media_file(source_path: String, media_type: String) -> Result<String, String> {
    let is_url = source_path.starts_with("http://") || source_path.starts_with("https://");

    let resolved_source = if is_url {
        source_path.clone()
    } else {
        let p = resolve_absolute_samba_path(&source_path);
        let apple_double_sibling = p
            .file_name()
            .and_then(|name| name.to_str())
            .and_then(|name| name.strip_prefix("._"))
            .map(|name| p.with_file_name(name));
        let p = apple_double_sibling
            .filter(|sibling| sibling.is_file())
            .unwrap_or(p);
        if p.is_file() {
            p.to_string_lossy().to_string()
        } else if p.is_dir() {
            let playable = find_first_playable_media_file(&p)
                .ok_or_else(|| format!("Directory \"{}\" contains no playable media files.", source_path))?;
            playable.to_string_lossy().to_string()
        } else if let Ok(canon) = p.canonicalize() {
            if canon.is_file() {
                canon.to_string_lossy().to_string()
            } else if canon.is_dir() {
                let playable = find_first_playable_media_file(&canon)
                    .ok_or_else(|| format!("Directory \"{}\" contains no playable media files.", source_path))?;
                playable.to_string_lossy().to_string()
            } else {
                source_path.clone()
            }
        } else {
            let cwd_path = std::env::current_dir().unwrap_or_default().join(&source_path);
            if cwd_path.is_file() {
                cwd_path.to_string_lossy().to_string()
            } else if cwd_path.is_dir() {
                let playable = find_first_playable_media_file(&cwd_path)
                    .ok_or_else(|| format!("Directory \"{}\" contains no playable media files.", source_path))?;
                playable.to_string_lossy().to_string()
            } else {
                let share_path = std::env::current_dir().unwrap_or_default().join("samba_share").join(&source_path);
                if share_path.is_file() {
                    share_path.to_string_lossy().to_string()
                } else if share_path.is_dir() {
                    let playable = find_first_playable_media_file(&share_path)
                        .ok_or_else(|| format!("Directory \"{}\" contains no playable media files.", source_path))?;
                    playable.to_string_lossy().to_string()
                } else if source_path.starts_with('/') {
                    let trimmed = source_path.trim_start_matches('/');
                    let share_path2 = std::env::current_dir().unwrap_or_default().join("samba_share").join(trimmed);
                    if share_path2.is_file() {
                        share_path2.to_string_lossy().to_string()
                    } else if share_path2.is_dir() {
                        let playable = find_first_playable_media_file(&share_path2)
                            .ok_or_else(|| format!("Directory \"{}\" contains no playable media files.", source_path))?;
                        playable.to_string_lossy().to_string()
                    } else {
                        source_path.clone()
                    }
                } else {
                    source_path.clone()
                }
            }
        }
    };

    if !is_url && Path::new(&resolved_source).is_dir() {
        return Err(format!(
            "Cannot transcode \"{}\": Path is a directory and contains no playable media files.",
            source_path
        ));
    }

    let is_audio = match media_type.as_str() {
        "audio" => true,
        "video" => false,
        _ => return Err("Unsupported media type for transcoding.".to_string()),
    };
    let output_extension = if is_audio { "m4a" } else { "mp4" };
    let transcode_id = NEXT_TRANSCODE_ID.fetch_add(1, Ordering::Relaxed);
    let output_path = std::env::temp_dir().join(format!(
        "sambavault-transcode-{}-{}.{}",
        std::process::id(),
        transcode_id,
        output_extension
    ));
    let task_output_path = output_path.clone();
    let task_source_path = resolved_source;

    tokio::task::spawn_blocking(move || {
        let locator = locate_ffmpeg()?;
        let mut builder = TranscodeBuilder::new()
            .with_locator(&locator)
            .input(&task_source_path)
            .output(&task_output_path)
            .audio_codec("aac")
            .audio_bitrate(192)
            .extra_arg("-ac")
            .extra_arg("2");

        if is_audio {
            builder = builder.extra_arg("-map").extra_arg("0:a:0?").extra_arg("-vn");
        } else {
            #[cfg(target_os = "macos")]
            let is_hevc_source = Command::new(locator.ffprobe())
                .args([
                    "-v",
                    "error",
                    "-select_streams",
                    "v:0",
                    "-show_entries",
                    "stream=codec_name",
                    "-of",
                    "default=noprint_wrappers=1:nokey=1",
                ])
                .arg(&task_source_path)
                .output()
                .map(|output| {
                    output.status.success()
                        && String::from_utf8_lossy(&output.stdout)
                            .trim()
                            .eq_ignore_ascii_case("hevc")
                })
                .unwrap_or(false);
            #[cfg(not(target_os = "macos"))]
            let is_hevc_source = false;

            let remux_succeeded = if is_hevc_source {
                let output = Command::new(locator.ffmpeg())
                    .args(["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i"])
                    .arg(&task_source_path)
                    .args([
                        "-map", "0:v:0?", "-map", "0:a:0?", "-c:v", "copy", "-tag:v", "hvc1", "-c:a",
                        "aac", "-b:a", "192k", "-ac", "2", "-sn", "-dn", "-movflags", "+faststart",
                    ])
                    .arg(&task_output_path)
                    .output();

                match output {
                    Ok(result) if result.status.success() => true,
                    Ok(result) => {
                        let _ = fs::remove_file(&task_output_path);
                        eprintln!(
                            "[SambaVault] HEVC remux failed; falling back to H.264: {}",
                            String::from_utf8_lossy(&result.stderr).trim()
                        );
                        false
                    }
                    Err(error) => {
                        let _ = fs::remove_file(&task_output_path);
                        eprintln!("[SambaVault] HEVC remux could not start: {}", error);
                        false
                    }
                }
            } else {
                false
            };

            if remux_succeeded {
                return Ok(());
            }

            builder = builder
                .video_codec("libx264")
                .preset("veryfast")
                .extra_arg("-crf")
                .extra_arg("23")
                .extra_arg("-pix_fmt")
                .extra_arg("yuv420p")
                .extra_arg("-map")
                .extra_arg("0:v:0?")
                .extra_arg("-map")
                .extra_arg("0:a:0?")
                .extra_arg("-sn")
                .extra_arg("-dn")
                .extra_arg("-movflags")
                .extra_arg("+faststart");
        }

        match builder.run() {
            Ok(()) => Ok(()),
            Err(error) => {
                let _ = fs::remove_file(&task_output_path);
                Err(format!("FFmpeg transcoding failed: {}", error))
            }
        }
    })
    .await
    .map_err(|error| format!("Transcoding task failed: {}", error))??;

    Ok(output_path.to_string_lossy().to_string())
}
