pub mod model;
pub mod format;
pub mod data;
pub mod feed;
pub mod sim;
pub mod raildriver;
pub mod vavis_feed;
pub mod announce;
pub mod settings;
pub mod network;
pub mod server;
pub mod engine;
pub mod app;
pub mod window_size;
pub mod hotkeys;
pub mod repair;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(hotkeys::plugin())
        // pamatuje si velikost, polohu a maximalizaci okna mezi spuštěními;
        // hlavní okno obnovujeme sami (window_size.rs – oprava zmenšování při různém měřítku monitorů)
        .plugin(tauri_plugin_window_state::Builder::default().skip_initial_state("main").build())
        .setup(|app| {
            window_size::restore(app.handle(), "main");
            if cfg!(debug_assertions) {
                app.handle().plugin(tauri_plugin_log::Builder::default().level(log::LevelFilter::Info).build())?;
            }
            use tauri::Manager;
            // vše běží na tokio runtime Tauri
            let state = tauri::async_runtime::block_on(async { app::start() });
            app.manage(state);
            app.manage(hotkeys::Hotkeys::default());
            let shortcuts = app.state::<app::AppState>().settings.lock().unwrap().shortcuts.clone();
            hotkeys::apply(app.handle(), &shortcuts);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app::engine_action,
            app::test_announcement,
            app::search_trains,
            app::get_reasons,
            app::get_operative_reasons,
            app::get_settings,
            app::save_settings,
            app::shortcut_errors,
            app::network_info,
            app::audio_devices,
            app::pick_vavis_dir,
            app::pick_dll_path,
            app::pick_railworks_dir,
            app::repair_status,
            app::repair_apply,
            app::repair_restore,
            app::repair_pick_file,
            app::repair_open_backups,
            app::voice_status,
            app::voice_save,
        ])
        .run(tauri::generate_context!())
        .expect("chyba při spuštění aplikace");
}
