//! The macOS side: a Core Graphics event tap on its own run loop.
//!
//! The tap needs the Accessibility permission. Until it is granted the tap
//! cannot be created, so this keeps trying rather than making the person
//! restart the app. Password fields hide their keys from every tap.

use std::sync::atomic::{AtomicPtr, Ordering};
use std::time::{Duration, Instant};

use core_foundation::base::TCFType;
use core_foundation::runloop::{kCFRunLoopCommonModes, CFRunLoop};
use core_graphics::event::{
    CGEvent, CGEventTap, CGEventTapLocation, CGEventTapOptions, CGEventTapPlacement, CGEventType,
    CallbackResult, EventField,
};

use super::{SharedState, SHARED};
use crate::input::{self, mac};
use crate::mouse_hotkeys::Button;
use crate::socd::Action;

/// The tap's port, so it can be switched back on if macOS turns it off.
static PORT: AtomicPtr<std::ffi::c_void> = AtomicPtr::new(std::ptr::null_mut());

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventTapEnable(tap: *mut std::ffi::c_void, enable: bool);
}

pub fn install(shared: SharedState) {
    let _ = SHARED.set(shared);
    std::thread::spawn(|| {
        let mut reported = false;
        loop {
            let tap = CGEventTap::new(
                CGEventTapLocation::HID,
                CGEventTapPlacement::HeadInsertEventTap,
                CGEventTapOptions::Default,
                vec![
                    CGEventType::KeyDown,
                    CGEventType::KeyUp,
                    CGEventType::FlagsChanged,
                    CGEventType::LeftMouseDown,
                    CGEventType::LeftMouseUp,
                    CGEventType::RightMouseDown,
                    CGEventType::RightMouseUp,
                    CGEventType::OtherMouseDown,
                    CGEventType::OtherMouseUp,
                    CGEventType::MouseMoved,
                    CGEventType::LeftMouseDragged,
                    CGEventType::RightMouseDragged,
                    CGEventType::OtherMouseDragged,
                    CGEventType::ScrollWheel,
                ],
                |_, kind, event| handle(kind, event),
            );
            let source = tap
                .as_ref()
                .ok()
                .and_then(|tap| tap.mach_port().create_runloop_source(0).ok());
            if let (Ok(tap), Some(source)) = (&tap, source) {
                CFRunLoop::get_current().add_source(&source, unsafe { kCFRunLoopCommonModes });
                PORT.store(
                    tap.mach_port().as_concrete_TypeRef().cast(),
                    Ordering::SeqCst,
                );
                tap.enable();
                note(true, "hook installed");
                CFRunLoop::run_current();
                return;
            }
            if !reported {
                reported = true;
                note(
                    false,
                    "hook failed: allow Crossup under Privacy & Security, Accessibility",
                );
            }
            std::thread::sleep(Duration::from_secs(2));
        }
    });
}

fn note(installed: bool, line: &str) {
    if let Some(shared) = SHARED.get() {
        if let Ok(mut state) = shared.lock() {
            state.installed = installed;
            state.note(line.to_string());
        }
    }
}

fn handle(kind: CGEventType, event: &CGEvent) -> CallbackResult {
    if matches!(
        kind,
        CGEventType::TapDisabledByTimeout | CGEventType::TapDisabledByUserInput
    ) {
        let port = PORT.load(Ordering::SeqCst);
        if !port.is_null() {
            unsafe { CGEventTapEnable(port, true) };
        }
        return CallbackResult::Keep;
    }
    // Our own replay must never be re-processed.
    if event.get_integer_value_field(EventField::EVENT_SOURCE_USER_DATA) == mac::OURS {
        return CallbackResult::Keep;
    }

    match kind {
        CGEventType::KeyDown | CGEventType::KeyUp => {
            let code = event.get_integer_value_field(EventField::KEYBOARD_EVENT_KEYCODE) as u16;
            if key(code, matches!(kind, CGEventType::KeyDown)) {
                return CallbackResult::Drop;
            }
        }
        CGEventType::FlagsChanged => {
            let code = event.get_integer_value_field(EventField::KEYBOARD_EVENT_KEYCODE) as u16;
            let consumed = match mac::modifier_bits(code) {
                Some((_, side)) => key(code, event.get_flags().bits() & side != 0),
                // Caps Lock reports one change per press and nothing on release.
                None if code == 57 => {
                    let consumed = key(code, true);
                    key(code, false);
                    consumed
                }
                None => false,
            };
            if consumed {
                return CallbackResult::Drop;
            }
        }
        _ => mouse(kind, event),
    }
    CallbackResult::Keep
}

/// One physical key. Returns whether it should be swallowed.
fn key(code: u16, down: bool) -> bool {
    let Some(scan) = mac::scan(code) else {
        return false;
    };
    // The recorder sees the physical key, before any remap.
    crate::replay::capture_key(scan, down);

    let Some(shared) = SHARED.get() else {
        return false;
    };
    let Ok(mut state) = shared.lock() else {
        return false;
    };
    if !state.settings.hook_enabled {
        return false;
    }

    let now = Instant::now();
    if now.duration_since(state.last_probe) > Duration::from_millis(200) {
        state.last_probe = now;
        let program = super::foreground_program();
        let released = state.retarget(&program);
        send(&released);
    }

    let decision = state.engine.on_key(scan, down, false);
    for line in &decision.notes {
        let line = format!("{}: {line}", crate::keys::label(scan));
        state.note(line);
    }
    send(&decision.actions);
    decision.consume
}

/// Mouse events are only ever read, never swallowed.
fn mouse(kind: CGEventType, event: &CGEvent) {
    let point = event.location();
    let (x, y) = (point.x as i32, point.y as i32);
    let other = || match event.get_integer_value_field(EventField::MOUSE_EVENT_BUTTON_NUMBER) {
        2 => Some((Button::Middle, "middle")),
        3 => Some((Button::Back, "back")),
        4 => Some((Button::Forward, "forward")),
        _ => None,
    };
    let (button, down) = match kind {
        CGEventType::MouseMoved
        | CGEventType::LeftMouseDragged
        | CGEventType::RightMouseDragged
        | CGEventType::OtherMouseDragged => {
            crate::replay::capture_move(x, y);
            return;
        }
        CGEventType::ScrollWheel => {
            let notches =
                event.get_integer_value_field(EventField::SCROLL_WHEEL_EVENT_DELTA_AXIS_1) as i32;
            if notches != 0 {
                crate::replay::capture_wheel(notches, x, y);
                let wheel = if notches > 0 {
                    Button::WheelUp
                } else {
                    Button::WheelDown
                };
                crate::mouse_hotkeys::dispatch(wheel, true);
            }
            return;
        }
        CGEventType::LeftMouseDown => (Some((Button::Left, "left")), true),
        CGEventType::LeftMouseUp => (Some((Button::Left, "left")), false),
        CGEventType::RightMouseDown => (Some((Button::Right, "right")), true),
        CGEventType::RightMouseUp => (Some((Button::Right, "right")), false),
        CGEventType::OtherMouseDown => (other(), true),
        CGEventType::OtherMouseUp => (other(), false),
        _ => return,
    };
    if let Some((button, name)) = button {
        crate::replay::capture_button(name, down, x, y);
        crate::mouse_hotkeys::dispatch(button, down);
    }
}

pub(super) fn send(actions: &[Action]) {
    for action in actions {
        let (scan, down) = match action {
            Action::Down(scan) => (*scan, true),
            Action::Up(scan) => (*scan, false),
        };
        input::key(scan, down);
    }
}

/// Names of the apps that are running, for the profile picker.
pub fn running_processes() -> Vec<String> {
    let mut names = crate::window::app_names();
    names.sort_by_key(|name| name.to_ascii_lowercase());
    names.dedup();
    names
}
