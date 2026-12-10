#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// Start the cross-platform desktop application.
fn main() {
    querydesk_lib::run()
}
