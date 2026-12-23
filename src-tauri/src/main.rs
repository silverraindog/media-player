use std::fs;
use tauri::AppHandle;

mod ai;
mod db;
pub mod paths;
pub mod permissions;
pub mod players;
pub mod samba_ops;
pub mod scanner;
pub mod transcode;

#[tauri::command]
fn vault_save_state(app_handle: AppHandle, state: String) -> Result<(), String> {
    let data_dir = db::get_data_dir(&app_handle);
    let state_path = data_dir.join("state.json");
    fs::write(state_path, state).map_err(|e| e.to_string())
}

#[tauri::command]
fn vault_get_state(app_handle: AppHandle) -> Result<String, String> {
    let data_dir = db::get_data_dir(&app_handle);
    let state_path = data_dir.join("state.json");
    if state_path.exists() {
        fs::read_to_string(state_path).map_err(|e| e.to_string())
    } else {
        Ok("{}".to_string())
    }
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            if let Err(e) = db::init_db(&app.handle()) {
                eprintln!("[SambaVault] Failed to initialize SQLite database: {}", e);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            samba_ops::perform_fast_scan,
            samba_ops::scan_samba_volume,
            samba_ops::check_volume_mounted,
            samba_ops::list_mounted_volumes,
            samba_ops::probe_local_port,
            samba_ops::mount_samba_share,
            players::open_in_system_player,
            players::open_in_vlc,
            players::open_in_iina,
            paths::check_path_exists,
            paths::checkPathExists,
            paths::check_path_integrity,
            paths::check_path_metadata,
            paths::resolve_path_verbose,
            paths::debug_path_resolution,
            samba_ops::find_episode_media_file,
            vault_save_state,
            vault_get_state,
            transcode::cleanup_transcoded_file,
            transcode::vault_purge_transcode_cache,
            paths::fix_path_permissions,
            samba_ops::run_samba_diagnostic,
            permissions::check_full_disk_access,
            permissions::verify_full_disk_access_preflight,
            permissions::open_macos_security_privacy,
            permissions::request_full_disk_access_and_register,
            db::get_all_media,
            db::get_movies,
            db::get_series,
            db::get_albums,
            db::get_media_by_type,
            db::save_media,
            db::save_media_batch,
            db::get_vault_state,
            db::save_vault_state,
            db::update_watch_progress,
            db::reset_database,
            db::get_chapter_bookmarks,
            db::add_chapter_bookmark,
            db::delete_chapter_bookmark,
            ai::generate_synopsis,
            permissions::diagnostic_check_full_disk_access,
            permissions::check_tcc_access,
            samba_ops::scan_and_import_volumes,
            transcode::transcode_media_file,
            transcode::probe_media_file,
            transcode::check_ffmpeg_codecs,
            transcode::set_custom_ffmpeg_path,
            transcode::get_detected_ffmpeg_path,
            transcode::validate_ffmpeg_sidecar,
            transcode::check_bundled_ffmpeg,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
