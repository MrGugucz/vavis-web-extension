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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
