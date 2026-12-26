// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[cfg(windows)]
use std::ffi::c_void;
use std::fs;
use tauri::{WebviewUrl, WebviewWindowBuilder};

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {name}! You've been greeted from Rust!")
}

/// 把导出的数据写到用户选定的路径（浏览器端的下载在 WebView 里不可用，所以桌面 / 安卓走这里）。
#[tauri::command]
fn save_file(path: String, data: Vec<u8>) -> Result<(), String> {
    fs::write(&path, data).map_err(|e| format!("写入 {path} 失败：{e}"))
}

#[cfg(windows)]
#[link(name = "dwmapi")]
unsafe extern "system" {
    fn DwmSetWindowAttribute(hwnd: *mut c_void, attribute: u32, value: *const c_void, size: u32) -> i32;
}

/// Windows 11：让系统把窗口画成圆角（DWMWA_WINDOW_CORNER_PREFERENCE / DWMWCP_ROUND）。
/// 旧系统不认识这个属性，调用失败后保持直角。
#[cfg(windows)]
fn round_corners(window: &tauri::WebviewWindow) {
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWCP_ROUND: i32 = 2;
    if let Ok(hwnd) = window.hwnd() {
        let preference = DWMWCP_ROUND;
        unsafe {
            DwmSetWindowAttribute(
                hwnd.0,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                &preference as *const i32 as *const c_void,
                std::mem::size_of::<i32>() as u32,
            );
        }
    }
}

/// 主窗口。`LUMINA_WEBVIEW_ARGS` 只给自动化验收用（例如 `--remote-debugging-port=9333`），
/// 不设置时不会带任何额外参数。
fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let mut window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("琉明 Lumina")
        .inner_size(1200.0, 800.0)
        .min_inner_size(360.0, 480.0);
    // 不要系统标题栏与控制按钮：标题栏由前端自绘（TitleBar.vue），拖动区与最小化 / 最大化 / 关闭都在里面。
    // 只有桌面有系统窗口；安卓没有这个方法。
    #[cfg(desktop)]
    {
        window = window.decorations(false);
    }
    if let Ok(args) = std::env::var("LUMINA_WEBVIEW_ARGS") {
        if !args.is_empty() {
            window = window.additional_browser_args(&args);
        }
    }
    let window = window.build()?;
    #[cfg(windows)]
    round_corners(&window);
    #[cfg(not(windows))]
    drop(window);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![greet, save_file])
        .setup(setup)
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
