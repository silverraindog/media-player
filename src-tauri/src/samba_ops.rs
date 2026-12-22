use crate::db;
use crate::paths::{portable_relative_path, resolve_absolute_samba_path};
use crate::scanner;
use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::collections::HashSet;
use std::fs;
use std::hash::{Hash, Hasher};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};
use walkdir::WalkDir;

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ScannedFileItem {
    pub name: String,
    pub path: String,
    pub rel_path: String,
    pub size: u64,
    pub is_dir: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgressEvent {
    pub scanned_count: usize,
    pub current_file: String,
    pub current_path: String,
    pub is_dir: bool,
    pub items: Vec<ScannedFileItem>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct VolumeMountInfo {
    pub is_mounted: bool,
    pub mount_path: String,
    pub files: Vec<String>,
    pub permission_denied: bool,
    pub error_details: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct NetworkProbeResult {
    pub reachable: bool,
    pub latency_ms: u64,
    pub message: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct MountActionResult {
    pub success: bool,
    pub message: String,
    pub stdout: Option<String>,
    pub stderr: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ScanVolumeResult {
    pub success: bool,
    pub mount_path: String,
    pub items: Vec<ScannedFileItem>,
    pub total_scanned: usize,
    pub error: Option<String>,
}

fn normalize_episode_filename(file_name: &str) -> String {
    file_name
        .chars()
        .filter(|character| character.is_ascii_alphanumeric())
        .map(|character| character.to_ascii_uppercase())
        .collect()
}

fn filename_matches_episode(file_name: &str, season: u32, episode: u32) -> bool {
    let normalized = normalize_episode_filename(file_name);
    let episode_padded = format!("{:02}", episode);
    let season_padded = format!("{:02}", season);
    [
        format!("S{}E{}", season_padded, episode_padded),
        format!("S{}E{}", season, episode),
        format!("{}X{}", season, episode_padded),
    ]
    .iter()
    .any(|pattern| normalized.contains(pattern))
}

#[tauri::command]
pub async fn find_episode_media_file(
    path: String,
    season: u32,
    episode: u32,
) -> Result<Option<String>, String> {
    let root = resolve_absolute_samba_path(&path);
    if !root.is_dir() {
        return Ok(None);
    }

    tokio::task::spawn_blocking(move || {
        let media_extensions = [
            "mp4", "mkv", "m4v", "webm", "avi", "mov", "ts", "m2ts", "wmv", "flv",
        ];

        WalkDir::new(&root)
            .max_depth(8)
            .sort_by_file_name()
            .into_iter()
            .filter_map(Result::ok)
            .filter(|entry| entry.file_type().is_file())
            .filter(|entry| !entry.file_name().to_string_lossy().starts_with("._"))
            .find(|entry| {
                let is_video = entry
                    .path()
                    .extension()
                    .and_then(|extension| extension.to_str())
                    .map(|extension| {
                        media_extensions.contains(&extension.to_ascii_lowercase().as_str())
                    })
                    .unwrap_or(false);
                is_video
                    && filename_matches_episode(&entry.file_name().to_string_lossy(), season, episode)
            })
            .map(|entry| entry.path().to_string_lossy().to_string())
    })
    .await
    .map_err(|error| format!("Episode file search failed: {}", error))
}

#[cfg(test)]
mod episode_filename_tests {
    use super::filename_matches_episode;

    #[test]
    fn matches_zero_based_episode_with_separators() {
        assert!(filename_matches_episode(
            "Battlestar.Galactica.(2003).S00.E01.Miniseries.mkv",
            0,
            1
        ));
    }

    #[test]
    fn does_not_match_a_different_episode_or_season() {
        assert!(!filename_matches_episode("Battlestar.S00.E02.mkv", 0, 1));
        assert!(!filename_matches_episode("Battlestar.S01.E01.mkv", 0, 1));
    }
}

fn generate_media_id(path: &str) -> String {
    let mut s = DefaultHasher::new();
    path.hash(&mut s);
    format!("{:x}", s.finish())
}

#[tauri::command]
pub async fn scan_and_import_volumes(
    app_handle: tauri::AppHandle,
    mount_paths: Option<Vec<String>>,
) -> Result<Vec<String>, String> {
    let paths = mount_paths.unwrap_or_default();
    let mut results = Vec::new();

    for path_str in paths {
        let path = PathBuf::from(&path_str);

        if let Err(e) = fs::metadata(&path) {
            results.push(format!("Permission denied for {}: {}", path_str, e));
            continue;
        }

        let walker = WalkDir::new(&path).follow_links(true).into_iter();

        let mut count = 0;
        for entry_res in walker {
            let entry = match entry_res {
                Ok(e) => e,
                Err(err) => {
                    eprintln!(
                        "[Scanner] [Permission Denied/Error] Path: {:?} | Error: {:?}",
                        err.path().unwrap_or(Path::new("unknown")),
                        err
                    );
                    continue;
                }
            };

            let entry_path = entry.path();
            if entry_path.is_dir() {
                continue;
            }

            let name = entry.file_name().to_string_lossy().to_string();
            let full_path = entry_path.to_string_lossy().to_string();

            let media_item = db::MediaItem {
                id: generate_media_id(&full_path),
                media_type: "file".to_string(),
                title: name,
                original_title: None,
                synopsis: "No synopsis available".to_string(),
                year: None,
                rating: None,
                poster_url: None,
                fanart_url: None,
                genres: None,
                cast: None,
                recommended_folder: Some(path_str.clone()),
                raw_data: None,
                file_size_bytes: Some(entry.metadata().map(|m| m.len() as i64).unwrap_or(0)),
                created_at: None,
                updated_at: None,
                file_path: Some(full_path.clone()),
            };

            if let Err(e) = db::save_media(app_handle.clone(), media_item) {
                eprintln!("[DB] Failed to save media {}: {}", full_path, e);
            } else {
                count += 1;
            }
        }
        results.push(format!("Successfully imported {} items from {}", count, path_str));
    }
    Ok(results)
}

fn should_skip_walk_entry(raw_name: &std::ffi::OsStr) -> bool {
    let name = raw_name.to_string_lossy();
    let lower = name.to_ascii_lowercase();
    name.starts_with("._")
        || lower == ".ds_store"
        || lower == "thumbs.db"
        || lower == "desktop.ini"
        || lower == ".appledouble"
        || lower == "@eadir"
        || lower == "#recycle"
        || lower == "$recycle.bin"
        || lower == "system volume information"
        || lower.starts_with(".spotlight-")
        || lower.starts_with(".trashes")
        || lower.starts_with(".fseventsd")
        || lower.starts_with(".documentrevisions-")
        || lower.starts_with(".temporaryitems")
}

#[tauri::command]
pub async fn perform_fast_scan(
    window: tauri::Window,
    root_path: Option<String>,
    safe_scan: Option<bool>,
    max_depth: Option<usize>,
) -> Result<Vec<ScannedFileItem>, String> {
    let target = root_path.unwrap_or_default();
    let resolved_path = resolve_absolute_samba_path(&target);
    if !resolved_path.exists() {
        return Err(format!("Root path does not exist: {}", resolved_path.display()));
    }

    let is_safe = safe_scan.unwrap_or(false);
    let depth_limit = max_depth.unwrap_or(if is_safe { 3 } else { 30 });
    let max_scan_items = if is_safe { 20000 } else { 500000 };

    let debug_enabled = std::env::var("RUST_LOG")
        .map(|v| v == "debug" || v == "trace")
        .unwrap_or(false)
        || std::env::var("DEBUG_WALK")
            .map(|v| v == "1" || v == "true")
            .unwrap_or(false);

    let res = tokio::task::spawn_blocking(move || {
        let mut items = Vec::new();
        let mut pending_items = Vec::new();
        let mut scanned_count = 0;
        let mut permission_denied_count = 0;
        let mut first_permission_denied_path = String::new();

        let mut walker_builder = WalkDir::new(&resolved_path);
        if !is_safe {
            walker_builder = walker_builder.follow_links(true);
        } else {
            walker_builder = walker_builder.follow_links(false);
        }
        let walker = walker_builder
            .max_depth(depth_limit)
            .into_iter()
            .filter_entry(|e| e.depth() == 0 || !should_skip_walk_entry(e.file_name()));

        for entry_res in walker {
            if scanned_count >= max_scan_items {
                if debug_enabled {
                    eprintln!(
                        "[WalkDir Debug] Reached max scan limit of {} items. Stopping walk.",
                        max_scan_items
                    );
                }
                break;
            }

            let entry = match entry_res {
                Ok(e) => e,
                Err(err) => {
                    if err
                        .io_error()
                        .map_or(false, |io_err| io_err.kind() == std::io::ErrorKind::PermissionDenied)
                    {
                        permission_denied_count += 1;
                        let p = err
                            .path()
                            .unwrap_or(Path::new("unknown"))
                            .to_string_lossy()
                            .to_string();
                        if first_permission_denied_path.is_empty() {
                            first_permission_denied_path = p.clone();
                        }
                        eprintln!("[Scanner] [Permission Denied] Path: {:?} | Error: {:?}", p, err);
                    } else if debug_enabled {
                        eprintln!(
                            "[Scanner] [Error] Path: {:?} | Error: {:?}",
                            err.path().unwrap_or(Path::new("unknown")),
                            err
                        );
                    }
                    continue;
                }
            };

            let raw_file_name = entry.file_name().to_string_lossy();
            if should_skip_walk_entry(entry.file_name()) {
                continue;
            }

            let entry_path = entry.path();
            if entry_path == resolved_path {
                continue;
            }

            let metadata = match entry.metadata() {
                Ok(m) => m,
                Err(err) => {
                    if debug_enabled {
                        eprintln!(
                            "[WalkDir Metadata Error] Path: {:?} | Error: {:?}",
                            entry_path, err
                        );
                    }
                    continue;
                }
            };

            let name = raw_file_name.to_string();
            let full_path_str = entry_path.to_string_lossy().to_string();
            let relative_path = entry_path.strip_prefix(&resolved_path).unwrap_or(entry_path);
            let rel_path = portable_relative_path(relative_path);

            let is_dir = metadata.is_dir();
            let size = if is_dir { 0 } else { metadata.len() };

            scanned_count += 1;

            let scanned_item = ScannedFileItem {
                name,
                path: full_path_str.clone(),
                rel_path,
                size,
                is_dir,
            };
            items.push(scanned_item.clone());
            pending_items.push(scanned_item);

            if scanned_count % 50 == 0 || is_dir || scanned_count == 1 {
                let _ = window.emit(
                    "scan-progress",
                    ScanProgressEvent {
                        scanned_count,
                        current_file: format!(
                            "[Scanner] {}",
                            items.last().map(|item| item.rel_path.as_str()).unwrap_or("")
                        ),
                        current_path: full_path_str.clone(),
                        is_dir,
                        items: std::mem::take(&mut pending_items),
                    },
                );
            }
        }

        if !pending_items.is_empty() {
            let _ = window.emit(
                "scan-progress",
                ScanProgressEvent {
                    scanned_count,
                    current_file: String::new(),
                    current_path: String::new(),
                    is_dir: false,
                    items: std::mem::take(&mut pending_items),
                },
            );
        }

        if items.is_empty() && permission_denied_count > 0 {
            let blocked_path = if !first_permission_denied_path.is_empty() {
                first_permission_denied_path
            } else {
                resolved_path.to_string_lossy().to_string()
            };
            return Err(format!(
                "macOS privacy/TCC blocked filesystem access to '{}' ({} permission denied barriers encountered). Please grant Full Disk Access to SambaVault in System Settings > Privacy & Security > Full Disk Access.",
                blocked_path,
                permission_denied_count
            ));
        }

        Ok(items)
    })
    .await
    .map_err(|e| format!("Task execution error: {}", e))?;

    res
}

#[tauri::command]
pub async fn check_volume_mounted(share_name: Option<String>) -> Result<VolumeMountInfo, String> {
    let target_share = share_name.unwrap_or_default();
    let candidate_paths = scanner::get_candidate_mount_paths(&target_share);

    for path in candidate_paths {
        if path.exists() {
            match fs::read_dir(&path) {
                Ok(read_dir) => {
                    let files: Vec<String> = read_dir
                        .filter_map(|e| e.ok())
                        .map(|e| e.file_name().to_string_lossy().to_string())
                        .take(100)
                        .collect();

                    return Ok(VolumeMountInfo {
                        is_mounted: true,
                        mount_path: path.display().to_string(),
                        files,
                        permission_denied: false,
                        error_details: None,
                    });
                }
                Err(err) => {
                    let is_perm = err.kind() == std::io::ErrorKind::PermissionDenied;
                    return Ok(VolumeMountInfo {
                        is_mounted: true,
                        mount_path: path.display().to_string(),
                        files: Vec::new(),
                        permission_denied: is_perm,
                        error_details: Some(format!(
                            "Permission denied reading {}: {}",
                            path.display(),
                            err
                        )),
                    });
                }
            }
        }
    }

    let default_mount = Path::new("/Volumes").join(&target_share);
    Ok(VolumeMountInfo {
        is_mounted: false,
        mount_path: default_mount.display().to_string(),
        files: Vec::new(),
        permission_denied: false,
        error_details: Some(format!(
            "Share '{}' is not currently mounted in /Volumes, /mnt, or /media",
            target_share
        )),
    })
}

#[tauri::command]
pub async fn list_mounted_volumes() -> Result<Vec<String>, String> {
    let mut volumes = Vec::new();
    let volumes_path = Path::new("/Volumes");

    if volumes_path.exists() {
        if let Ok(entries) = fs::read_dir(volumes_path) {
            for entry in entries.filter_map(|e| e.ok()) {
                let name = entry.file_name().to_string_lossy().to_string();
                if name != "Macintosh HD" && !name.starts_with('.') {
                    volumes.push(name);
                }
            }
        }
    }

    Ok(volumes)
}

#[tauri::command]
pub async fn probe_local_port(host: String, port: u16) -> Result<NetworkProbeResult, String> {
    let addr_str = format!("{}:{}", host, port);
    let start = Instant::now();

    let socket_addrs: Vec<SocketAddr> = match addr_str.to_socket_addrs() {
        Ok(addrs) => addrs.collect(),
        Err(err) => {
            return Ok(NetworkProbeResult {
                reachable: false,
                latency_ms: 0,
                message: format!("Failed to resolve hostname: {}", err),
            });
        }
    };

    if socket_addrs.is_empty() {
        return Ok(NetworkProbeResult {
            reachable: false,
            latency_ms: 0,
            message: "No socket address resolved".to_string(),
        });
    }

    let timeout = Duration::from_millis(2500);
    match TcpStream::connect_timeout(&socket_addrs[0], timeout) {
        Ok(_) => {
            let latency = start.elapsed().as_millis() as u64;
            Ok(NetworkProbeResult {
                reachable: true,
                latency_ms: latency,
                message: format!("Port {} is open and reachable ({}ms)", port, latency),
            })
        }
        Err(err) => {
            let latency = start.elapsed().as_millis() as u64;
            Ok(NetworkProbeResult {
                reachable: false,
                latency_ms: latency,
                message: format!("Connection failed: {}", err),
            })
        }
    }
}

#[tauri::command]
pub async fn mount_samba_share(
    server: Option<String>,
    host: Option<String>,
    share: String,
    port: Option<u16>,
    username: Option<String>,
    password: Option<String>,
    guest: Option<bool>,
    is_guest: Option<bool>,
) -> Result<MountActionResult, String> {
    let srv = server.or(host).unwrap_or_else(|| "127.0.0.1".to_string());
    let is_g = is_guest.or(guest).unwrap_or(false);
    let port_num = port.unwrap_or(445);

    let smb_url = if is_g || username.as_deref().unwrap_or("").is_empty() {
        if port_num == 445 {
            format!("smb://{}/{}", srv, share)
        } else {
            format!("smb://{}:{}/{}", srv, port_num, share)
        }
    } else if let Some(pass) = password.filter(|p| !p.is_empty()) {
        if port_num == 445 {
            format!("smb://{}:{}@{}/{}", username.unwrap_or_default(), pass, srv, share)
        } else {
            format!(
                "smb://{}:{}@{}:{}/{}",
                username.unwrap_or_default(),
                pass,
                srv,
                port_num,
                share
            )
        }
    } else if port_num == 445 {
        format!("smb://{}@{}/{}", username.unwrap_or_default(), srv, share)
    } else {
        format!(
            "smb://{}@{}:{}/{}",
            username.unwrap_or_default(),
            srv,
            port_num,
            share
        )
    };

    #[cfg(target_os = "macos")]
    {
        let output = Command::new("open").arg(&smb_url).output();

        match output {
            Ok(out) => {
                let stdout = String::from_utf8_lossy(&out.stdout).to_string();
                let stderr = String::from_utf8_lossy(&out.stderr).to_string();
                if out.status.success() {
                    Ok(MountActionResult {
                        success: true,
                        message: format!("Initiated macOS Finder mount for {}", smb_url),
                        stdout: Some(stdout),
                        stderr: Some(stderr),
                    })
                } else {
                    Ok(MountActionResult {
                        success: false,
                        message: format!("Mount command exited with code {:?}", out.status.code()),
                        stdout: Some(stdout),
                        stderr: Some(stderr),
                    })
                }
            }
            Err(e) => Ok(MountActionResult {
                success: false,
                message: format!("Failed to spawn macOS open command: {}", e),
                stdout: None,
                stderr: None,
            }),
        }
    }

    #[cfg(not(target_os = "macos"))]
    {
        Ok(MountActionResult {
            success: true,
            message: format!("Mount command constructed for {}", smb_url),
            stdout: None,
            stderr: None,
        })
    }
}

#[tauri::command]
pub async fn scan_samba_volume(
    window: tauri::Window,
    share_name: Option<String>,
    custom_path: Option<String>,
    extensions: Option<Vec<String>>,
    safe_scan: Option<bool>,
    max_depth: Option<usize>,
) -> Result<ScanVolumeResult, String> {
    let target_share = share_name.unwrap_or_default();
    let default_mount = Path::new("/Volumes").join(&target_share);
    let resolved_path = if let Some(custom) = custom_path {
        resolve_absolute_samba_path(&custom)
    } else {
        default_mount
    };

    if !resolved_path.exists() {
        return Ok(ScanVolumeResult {
            success: false,
            mount_path: resolved_path.display().to_string(),
            items: Vec::new(),
            total_scanned: 0,
            error: Some(format!("Volume or path is not mounted: {}", resolved_path.display())),
        });
    }

    let is_safe = safe_scan.unwrap_or(false);
    let depth_limit = max_depth.unwrap_or(if is_safe { 12 } else { 30 });
    let max_scan_items = if is_safe { 50000 } else { 500000 };

    let allowed_exts: Option<HashSet<String>> = extensions.map(|exts| {
        exts.into_iter()
            .map(|e| e.to_lowercase().trim_start_matches('.').to_string())
            .collect()
    });

    let debug_enabled = std::env::var("RUST_LOG")
        .map(|v| v == "debug" || v == "trace")
        .unwrap_or(false)
        || std::env::var("DEBUG_WALK")
            .map(|v| v == "1" || v == "true")
            .unwrap_or(false);

    let mut items = Vec::new();
    let mut scanned_count = 0;
    let mut permission_denied_count = 0;
    let mut first_permission_denied_path = String::new();

    let walker = WalkDir::new(&resolved_path)
        .follow_links(!is_safe)
        .max_depth(depth_limit)
        .into_iter()
        .filter_entry(|e| e.depth() == 0 || !should_skip_walk_entry(e.file_name()));
    for entry_res in walker {
        if scanned_count >= max_scan_items {
            if debug_enabled {
                eprintln!(
                    "[WalkDir Debug] Reached max scan limit of {} items. Stopping scan.",
                    max_scan_items
                );
            }
            break;
        }

        let entry = match entry_res {
            Ok(e) => e,
            Err(err) => {
                if err
                    .io_error()
                    .map_or(false, |io_err| io_err.kind() == std::io::ErrorKind::PermissionDenied)
                {
                    permission_denied_count += 1;
                    let p = err
                        .path()
                        .unwrap_or(Path::new("unknown"))
                        .to_string_lossy()
                        .to_string();
                    if first_permission_denied_path.is_empty() {
                        first_permission_denied_path = p.clone();
                    }
                    eprintln!("[Scanner] [Permission Denied] Path: {:?} | Error: {:?}", p, err);
                } else if debug_enabled {
                    eprintln!("[WalkDir Error] Path: {:?} | Error: {:?}", err.path(), err);
                }
                continue;
            }
        };

        let entry_path = entry.path();
        if entry_path == resolved_path {
            continue;
        }

        let metadata = match entry.metadata() {
            Ok(m) => m,
            Err(err) => {
                if debug_enabled {
                    eprintln!(
                        "[WalkDir Metadata Error] Path: {:?} | Error: {:?}",
                        entry_path, err
                    );
                }
                continue;
            }
        };

        let is_dir = metadata.is_dir();
        let raw_name = entry.file_name().to_string_lossy().to_string();
        if raw_name.starts_with("._") || raw_name == ".DS_Store" || raw_name == "Thumbs.db" {
            continue;
        }
        let name = raw_name;

        if !is_dir {
            if let Some(exts) = &allowed_exts {
                let ext = entry_path
                    .extension()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_lowercase();
                if !exts.contains(&ext) {
                    continue;
                }
            }
        }

        let full_path_str = entry_path.to_string_lossy().to_string();
        let relative_path = entry_path.strip_prefix(&resolved_path).unwrap_or(entry_path);
        let rel_path = portable_relative_path(relative_path);

        let size = if is_dir { 0 } else { metadata.len() };
        scanned_count += 1;

        if scanned_count % 50 == 0 || scanned_count == 1 {
            let _ = window.emit(
                "scan-progress",
                ScanProgressEvent {
                    scanned_count,
                    current_file: format!("[Scanner] {}", rel_path),
                    current_path: full_path_str.clone(),
                    is_dir: false,
                    items: Vec::new(),
                },
            );
        }

        items.push(ScannedFileItem {
            name,
            path: full_path_str,
            rel_path,
            size,
            is_dir,
        });
    }

    if items.is_empty() && permission_denied_count > 0 {
        let blocked_path = if !first_permission_denied_path.is_empty() {
            first_permission_denied_path
        } else {
            resolved_path.to_string_lossy().to_string()
        };
        return Ok(ScanVolumeResult {
            success: false,
            mount_path: resolved_path.to_string_lossy().to_string(),
            items: Vec::new(),
            total_scanned: 0,
            error: Some(format!(
                "macOS privacy/TCC blocked filesystem access to '{}' ({} permission barriers encountered). Please grant Full Disk Access to SambaVault in System Settings > Privacy & Security > Full Disk Access.",
                blocked_path,
                permission_denied_count
            )),
        });
    }

    let total = items.len();
    Ok(ScanVolumeResult {
        success: true,
        mount_path: resolved_path.to_string_lossy().to_string(),
        items,
        total_scanned: total,
        error: None,
    })
}

#[tauri::command]
pub async fn run_samba_diagnostic(host: String, share: String) -> Result<String, String> {
    let mut logs = Vec::new();
    logs.push(format!(
        "-- SambaVault Native Network Diagnostics for //{}/{} --",
        host, share
    ));

    logs.push(format!(
        "[DNS] Attempting native hostname resolution for '{}'...",
        host
    ));
    let resolved_addr = format!("{}:445", host);
    match ToSocketAddrs::to_socket_addrs(&resolved_addr) {
        Ok(addrs) => {
            let list: Vec<String> = addrs.map(|a| a.ip().to_string()).collect();
            if list.is_empty() {
                logs.push("[DNS] [WARN] Resolved address list is empty.".to_string());
            } else {
                logs.push(format!("[DNS] [SUCCESS] Resolved IPs: {:?}", list));
            }
        }
        Err(e) => {
            logs.push(format!("[DNS] [FAIL] DNS resolution failed: {}", e));
        }
    }

    logs.push("[Socket] Attempting TCP socket connection on port 445 (SMB)...".to_string());
    if let Ok(mut addrs) = ToSocketAddrs::to_socket_addrs(&resolved_addr) {
        if let Some(addr) = addrs.next() {
            match TcpStream::connect_timeout(&addr, Duration::from_secs(2)) {
                Ok(_) => {
                    logs.push(format!("[Socket] [SUCCESS] Connected successfully to {}", addr));
                }
                Err(e) => {
                    logs.push(format!("[Socket] [FAIL] Connection failed: {}", e));
                }
            }
        } else {
            logs.push("[Socket] [FAIL] No address could be resolved.".to_string());
        }
    } else {
        logs.push("[Socket] [FAIL] Invalid host/port combination.".to_string());
    }

    #[cfg(target_os = "macos")]
    {
        logs.push("[System] Running ping to measure latency...".to_string());
        if let Ok(output) = Command::new("ping").args(["-c", "3", "-t", "2", &host]).output() {
            let stdout = String::from_utf8_lossy(&output.stdout);
            if !stdout.is_empty() {
                logs.push(format!("[Ping Output]\n{}", stdout));
            } else {
                logs.push("[Ping] No output returned.".to_string());
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        logs.push("[System] Running ping to measure latency...".to_string());
        if let Ok(output) = Command::new("ping").args(["-n", "3", "-w", "2000", &host]).output() {
            let stdout = String::from_utf8_lossy(&output.stdout);
            if !stdout.is_empty() {
                logs.push(format!("[Ping Output]\n{}", stdout));
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        logs.push("[System] Running ping to measure latency...".to_string());
        if let Ok(output) = Command::new("ping").args(["-c", "3", "-W", "2", &host]).output() {
            let stdout = String::from_utf8_lossy(&output.stdout);
            if !stdout.is_empty() {
                logs.push(format!("[Ping Output]\n{}", stdout));
            }
        }
    }

    Ok(logs.join("\n"))
}
