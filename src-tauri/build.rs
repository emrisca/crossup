fn main() {
    let var = |name| std::env::var(name).unwrap_or_default();
    // The manifest tauri-build adds reaches the app only. A test program without
    // it cannot start on Windows (STATUS_ENTRYPOINT_NOT_FOUND), so with the
    // Microsoft linker the same manifest is linked into everything instead.
    if var("CARGO_CFG_TARGET_OS") != "windows" || var("CARGO_CFG_TARGET_ENV") != "msvc" {
        tauri_build::build();
        return;
    }
    let windows = tauri_build::WindowsAttributes::new_without_app_manifest();
    tauri_build::try_build(tauri_build::Attributes::new().windows_attributes(windows))
        .expect("tauri build script failed");
    let manifest = std::path::Path::new(&var("CARGO_MANIFEST_DIR")).join("windows.manifest");
    println!("cargo:rerun-if-changed=windows.manifest");
    println!("cargo:rustc-link-arg=/MANIFEST:EMBED");
    println!("cargo:rustc-link-arg=/MANIFESTINPUT:{}", manifest.display());
}
