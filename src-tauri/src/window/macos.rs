//! The macOS side of [`super`]: the Core Graphics window list and AppKit.
//!
//! Window titles are only reported with the Screen Recording permission;
//! without it a window is known by its app's name. Raising brings the whole app
//! forward, not one particular window of it.

use core_foundation::array::CFArray;
use core_foundation::base::{CFType, CFTypeRef, TCFType};
use core_foundation::dictionary::CFDictionary;
use core_foundation::number::CFNumber;
use core_foundation::string::{CFString, CFStringRef};
use core_graphics::geometry::CGRect;
use core_graphics::window::{
    kCGNullWindowID, kCGWindowBounds, kCGWindowLayer, kCGWindowListExcludeDesktopElements,
    kCGWindowListOptionOnScreenOnly, kCGWindowName, kCGWindowOwnerName, kCGWindowOwnerPID,
    CGWindowListCopyWindowInfo,
};
use objc2_app_kit::{
    NSApplicationActivationOptions, NSApplicationActivationPolicy, NSRunningApplication,
    NSWorkspace,
};

use super::Window;

/// The window's number.
pub type Handle = u32;

type Info = CFDictionary<CFString, CFType>;

struct Entry {
    pid: u32,
    layer: i64,
    owner: String,
    title: String,
    bounds: Option<CGRect>,
}

fn text(info: &Info, key: CFStringRef) -> String {
    let key = unsafe { CFString::wrap_under_get_rule(key) };
    info.find(&key)
        .and_then(|value| value.downcast::<CFString>())
        .map(|value| value.to_string())
        .unwrap_or_default()
}

fn number(info: &Info, key: CFStringRef) -> Option<i64> {
    let key = unsafe { CFString::wrap_under_get_rule(key) };
    info.find(&key)?.downcast::<CFNumber>()?.to_i64()
}

/// Everything on screen, front to back.
fn entries() -> Vec<Entry> {
    let raw = unsafe {
        CGWindowListCopyWindowInfo(
            kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements,
            kCGNullWindowID,
        )
    };
    if raw.is_null() {
        return Vec::new();
    }
    let list: CFArray<Info> = unsafe { CFArray::wrap_under_create_rule(raw) };
    list.iter()
        .map(|info| {
            let bounds_key = unsafe { CFString::wrap_under_get_rule(kCGWindowBounds) };
            let bounds = info
                .find(&bounds_key)
                .and_then(|value| value.downcast::<CFDictionary>())
                .and_then(|value| CGRect::from_dict_representation(&value));
            Entry {
                pid: number(&info, unsafe { kCGWindowOwnerPID }).unwrap_or(0) as u32,
                layer: number(&info, unsafe { kCGWindowLayer }).unwrap_or(-1),
                owner: text(&info, unsafe { kCGWindowOwnerName }),
                title: text(&info, unsafe { kCGWindowName }),
                bounds,
            }
        })
        .collect()
}

/// Ordinary windows of other apps, front to back.
pub fn visible() -> Vec<Window> {
    let ours = std::process::id();
    entries()
        .into_iter()
        .enumerate()
        .filter(|(_, e)| e.layer == 0 && e.pid != 0 && e.pid != ours)
        .map(|(index, e)| Window {
            hwnd: index as u32,
            title: if e.title.trim().is_empty() {
                e.owner.clone()
            } else {
                e.title
            },
            exe: exe_of_pid(e.pid),
            pid: e.pid,
        })
        .filter(|window| !window.title.trim().is_empty())
        .collect()
}

/// The executable name behind a process id, e.g. `Safari`.
pub fn exe_of_pid(pid: u32) -> String {
    if pid == 0 {
        return String::new();
    }
    let mut buffer = [0u8; 4096];
    let length = unsafe {
        libc::proc_pidpath(pid as i32, buffer.as_mut_ptr().cast(), buffer.len() as u32)
    };
    if length <= 0 {
        return String::new();
    }
    let path = String::from_utf8_lossy(&buffer[..length as usize]);
    path.rsplit('/').next().unwrap_or(&path).to_string()
}

fn front_pid() -> Option<u32> {
    entries()
        .into_iter()
        .find(|e| e.layer == 0 && e.pid != 0)
        .map(|e| e.pid)
}

pub fn foreground_program() -> String {
    front_pid().map(exe_of_pid).unwrap_or_default()
}

/// The app in front, unless it is this one.
pub fn front_token() -> Option<usize> {
    front_pid()
        .filter(|pid| *pid != std::process::id())
        .map(|pid| pid as usize)
}

pub fn is_front(token: usize) -> bool {
    front_pid() == Some(token as u32)
}

/// The process whose window is topmost at a point on screen.
pub(crate) fn pid_at(x: f64, y: f64) -> Option<u32> {
    entries()
        .into_iter()
        .find(|e| {
            (0..20).contains(&e.layer)
                && e.bounds.is_some_and(|b| {
                    x >= b.origin.x
                        && y >= b.origin.y
                        && x < b.origin.x + b.size.width
                        && y < b.origin.y + b.size.height
                })
        })
        .map(|e| e.pid)
}

/// Apps that appear in the Dock.
pub(crate) fn app_names() -> Vec<String> {
    NSWorkspace::sharedWorkspace()
        .runningApplications()
        .iter()
        .filter(|app| app.activationPolicy() == NSApplicationActivationPolicy::Regular)
        .map(|app| exe_of_pid(app.processIdentifier() as u32))
        .filter(|name| !name.is_empty())
        .collect()
}

pub fn activate(window: &Window) -> Result<(), String> {
    let refused = || {
        format!(
            "macOS would not let Crossup bring “{}” forward",
            window.title.trim()
        )
    };
    if front_pid() == Some(window.pid) {
        return Ok(());
    }
    let app = NSRunningApplication::runningApplicationWithProcessIdentifier(window.pid as i32)
        .ok_or_else(refused)?;
    #[allow(deprecated)]
    app.activateWithOptions(NSApplicationActivationOptions::ActivateIgnoringOtherApps);
    raise(window);
    for _ in 0..20 {
        if front_pid() == Some(window.pid) {
            return Ok(());
        }
        std::thread::sleep(std::time::Duration::from_millis(25));
    }
    Err(refused())
}

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXUIElementCreateApplication(pid: i32) -> CFTypeRef;
    fn AXUIElementCopyAttributeValue(
        element: CFTypeRef,
        attribute: CFStringRef,
        value: *mut CFTypeRef,
    ) -> i32;
    fn AXUIElementPerformAction(element: CFTypeRef, action: CFStringRef) -> i32;
}

fn attribute(element: CFTypeRef, name: &'static str) -> Option<CFType> {
    let name = CFString::from_static_string(name);
    let mut value: CFTypeRef = std::ptr::null();
    let status = unsafe {
        AXUIElementCopyAttributeValue(element, name.as_concrete_TypeRef(), &mut value)
    };
    (status == 0 && !value.is_null()).then(|| unsafe { CFType::wrap_under_create_rule(value) })
}

/// Raise the one window with this title, through Accessibility. When nothing
/// matches, bringing the app forward is all that happens.
fn raise(window: &Window) {
    let element = unsafe { AXUIElementCreateApplication(window.pid as i32) };
    if element.is_null() {
        return;
    }
    let app = unsafe { CFType::wrap_under_create_rule(element) };
    let Some(list) = attribute(app.as_CFTypeRef(), "AXWindows") else {
        return;
    };
    let list: CFArray<CFType> =
        unsafe { CFArray::wrap_under_get_rule(list.as_CFTypeRef().cast()) };
    for item in list.iter() {
        let title = attribute(item.as_CFTypeRef(), "AXTitle")
            .and_then(|value| value.downcast::<CFString>())
            .map(|value| value.to_string());
        if title.as_deref() == Some(window.title.as_str()) {
            let action = CFString::from_static_string("AXRaise");
            unsafe {
                AXUIElementPerformAction(item.as_CFTypeRef(), action.as_concrete_TypeRef())
            };
            return;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_executable_name_can_be_read_for_this_process() {
        let name = exe_of_pid(std::process::id());
        assert!(!name.is_empty() && !name.contains('/'), "got {name:?}");
        assert_eq!(exe_of_pid(0), "");
    }
}
