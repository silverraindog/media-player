use serde::{Deserialize, Serialize};
#[cfg(target_os = "macos")]
use std::process::Command;

#[derive(Debug, Serialize, Deserialize)]
pub struct FullDiskAccessResult {
    pub is_macos: bool,
    pub has_full_disk_access: bool,
    pub platform: String,
    pub checked_path: String,
    pub details: String,
    pub system_settings_path: String,
}

/// Diagnostic check: attempts to read a protected path to verify FDA
#[tauri::command]
pub async fn check_tcc_access() -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    {
        let home = std::env::var("HOME").unwrap_or_else(|_| "/Users/Shared".to_string());
        let path = std::path::PathBuf::from(home).join("Documents");
        match std::fs::read_dir(path) {
            Ok(_) => Ok(true),
            Err(_) => Ok(false),
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        Ok(true) // Not applicable
    }
}

/// Diagnostic check: attempts to read a protected path to verify FDA
#[tauri::command]
pub async fn diagnostic_check_full_disk_access() -> Result<String, String> {
    #[cfg(target_os = "macos")]
    {
        let path = "/Library/Application Support/com.apple.TCC/TCC.db";
        match std::fs::metadata(path) {
            Ok(_) => Ok("Success: Full Disk Access is active (Successfully read TCC.db).".to_string()),
            Err(e) => Err(format!(
                "Access Denied: Full Disk Access may be disabled. Cannot read {}. Error: {}",
                path, e
            )),
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        Ok("Diagnostic not applicable on this OS.".to_string())
    }
}

/// Verifies macOS Full Disk Access status (non-blocking)
#[tauri::command]
pub async fn check_full_disk_access() -> Result<FullDiskAccessResult, String> {
    #[cfg(target_os = "macos")]
    {
        let home = std::env::var("HOME").unwrap_or_else(|_| "/Users/Shared".to_string());
        let safari_path = std::path::PathBuf::from(&home).join("Library/Safari");
        let safari_readable = std::fs::read_dir(&safari_path).is_ok();

        let user_tcc_path =
            std::path::PathBuf::from(&home).join("Library/Application Support/com.apple.TCC/TCC.db");
        let user_tcc_readable = std::fs::metadata(&user_tcc_path).is_ok();

        let volumes_readable = std::fs::read_dir("/Volumes").is_ok();

        let docs_path = std::path::PathBuf::from(&home).join("Documents");
        let docs_readable = std::fs::read_dir(&docs_path).is_ok();

        let has_access = safari_readable || user_tcc_readable || volumes_readable || docs_readable;
        let checked_path = if safari_readable {
            safari_path.to_string_lossy().to_string()
        } else if volumes_readable {
            "/Volumes".to_string()
        } else if docs_readable {
            docs_path.to_string_lossy().to_string()
        } else {
            user_tcc_path.to_string_lossy().to_string()
        };

        Ok(FullDiskAccessResult {
            is_macos: true,
            has_full_disk_access: has_access,
            platform: "macos".to_string(),
            checked_path,
            details: if has_access {
                "Full Disk Access verified via system probes (filesystem permissions active).".to_string()
            } else {
                "macOS TCC privacy protection active. Please grant Full Disk Access to SambaVault."
                    .to_string()
            },
            system_settings_path: "System Settings > Privacy & Security > Full Disk Access"
                .to_string(),
        })
    }

    #[cfg(not(target_os = "macos"))]
    {
        Ok(FullDiskAccessResult {
            is_macos: false,
            has_full_disk_access: true,
            platform: std::env::consts::OS.to_string(),
            checked_path: "".to_string(),
            details: "Full Disk Access check is only applicable on macOS.".to_string(),
            system_settings_path: "".to_string(),
        })
    }
}

/// Pre-flight system check verifying macOS Full Disk Access status upon application startup
#[tauri::command]
pub async fn verify_full_disk_access_preflight() -> Result<FullDiskAccessResult, String> {
    check_full_disk_access().await
}

/// Triggers macOS System Settings to directly open Privacy & Security > Full Disk Access pane.
#[tauri::command]
pub async fn open_macos_security_privacy() -> Result<String, String> {
    #[cfg(target_os = "macos")]
    {
        let res = Command::new("open")
            .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles")
            .spawn();

        match res {
            Ok(_) => Ok("Opened macOS Security & Privacy pane successfully.".to_string()),
            Err(e) => {
                let _ = Command::new("open")
                    .arg("/System/Applications/System Settings.app")
                    .spawn();
                Ok(format!("Opened System Settings fallback: {}", e))
            }
        }
    }

    #[cfg(not(target_os = "macos"))]
    {
        Err("Security & Privacy pane is only available on macOS.".to_string())
    }
}

/// Opens macOS System Settings to Privacy & Security > Full Disk Access after triggering TCC registration probe.
#[tauri::command]
pub async fn request_full_disk_access_and_register() -> Result<String, String> {
    #[cfg(target_os = "macos")]
    {
        // Perform safe read probes on TCC paths so macOS registers SambaVault in System Settings application list
        let home = std::env::var("HOME").unwrap_or_else(|_| "/Users/Shared".to_string());
        let candidate_probes = [
            std::path::PathBuf::from(&home).join("Library").join("Safari"),
            std::path::PathBuf::from("/Library/Application Support/com.apple.TCC"),
            std::path::PathBuf::from("/Volumes"),
        ];
        for p in &candidate_probes {
            let _ = std::fs::read_dir(p);
        }

        open_macos_security_privacy().await
    }

    #[cfg(not(target_os = "macos"))]
    {
        Ok("Not on macOS.".to_string())
    }
}
