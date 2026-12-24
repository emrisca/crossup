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

/// End to end, with real events. A second tap behind the hook catches what comes
/// out and drops it, so nothing typed or clicked here reaches another app.
/// Needs Accessibility for whatever runs the tests:
/// `cargo test -- --ignored --test-threads=1`.
#[cfg(test)]
mod live {
    use super::*;
    use crate::config::{Mapping, Mode, Settings};
    use crate::hook::Shared;
    use crate::input::MouseButton;
    use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};
    use std::sync::{Arc, Mutex};

    /// Marks the events that stand in for the person's own.
    const PERSON: i64 = 0x5445_5354;

    #[derive(Debug, Clone, PartialEq)]
    enum Seen {
        Key(u16, bool),
        Click(&'static str, i64),
        Scroll(i64),
    }

    static SEEN: Mutex<Vec<Seen>> = Mutex::new(Vec::new());

    fn catch(kind: CGEventType, event: &CGEvent) -> CallbackResult {
        let mark = event.get_integer_value_field(EventField::EVENT_SOURCE_USER_DATA);
        if mark != mac::OURS && mark != PERSON {
            return CallbackResult::Keep;
        }
        let code = event.get_integer_value_field(EventField::KEYBOARD_EVENT_KEYCODE) as u16;
        let clicks = event.get_integer_value_field(EventField::MOUSE_EVENT_CLICK_STATE);
        let seen = match kind {
            CGEventType::KeyDown | CGEventType::KeyUp => {
                Seen::Key(code, matches!(kind, CGEventType::KeyDown))
            }
            CGEventType::FlagsChanged => Seen::Key(
                code,
                mac::modifier_bits(code)
                    .is_some_and(|(_, side)| event.get_flags().bits() & side != 0),
            ),
            CGEventType::LeftMouseDown => Seen::Click("left", clicks),
            CGEventType::RightMouseDown => Seen::Click("right", clicks),
            CGEventType::ScrollWheel => Seen::Scroll(
                event.get_integer_value_field(EventField::SCROLL_WHEEL_EVENT_DELTA_AXIS_1),
            ),
            _ => return CallbackResult::Drop,
        };
        SEEN.lock().unwrap().push(seen);
        CallbackResult::Drop
    }

    fn take() -> Vec<Seen> {
        std::thread::sleep(Duration::from_millis(250));
        std::mem::take(&mut SEEN.lock().unwrap())
    }

    fn person(code: u16, down: bool) {
        let source = CGEventSource::new(CGEventSourceStateID::HIDSystemState).unwrap();
        let event = CGEvent::new_keyboard_event(source, code, down).unwrap();
        event.set_integer_value_field(EventField::EVENT_SOURCE_USER_DATA, PERSON);
        event.post(CGEventTapLocation::HID);
        std::thread::sleep(Duration::from_millis(30));
    }

    #[test]
    #[ignore = "posts real input events"]
    fn the_hook_remaps_and_synthetic_input_arrives() {
        std::thread::spawn(|| {
            let tap = CGEventTap::new(
                CGEventTapLocation::HID,
                CGEventTapPlacement::TailAppendEventTap,
                CGEventTapOptions::Default,
                vec![
                    CGEventType::KeyDown,
                    CGEventType::KeyUp,
                    CGEventType::FlagsChanged,
                    CGEventType::LeftMouseDown,
                    CGEventType::LeftMouseUp,
                    CGEventType::RightMouseDown,
                    CGEventType::RightMouseUp,
                    CGEventType::ScrollWheel,
                ],
                |_, kind, event| catch(kind, event),
            )
            .expect("Accessibility is needed to run this");
            let source = tap.mach_port().create_runloop_source(0).unwrap();
            CFRunLoop::get_current().add_source(&source, unsafe { kCFRunLoopCommonModes });
            tap.enable();
            CFRunLoop::run_current();
        });
        std::thread::sleep(Duration::from_millis(300));

        // F1 becomes F2; F3 and F4 are opposites. The catching tap drops them all.
        let mut settings = Settings::default();
        settings.profiles[0].mappings = vec![
            Mapping { mode: Mode::Remap, source: 0x3B, dest: 0x3C },
            Mapping { mode: Mode::Opposite, source: 0x3D, dest: 0x3E },
            Mapping { mode: Mode::Opposite, source: 0x3E, dest: 0x3D },
        ];
        settings.hook_enabled = true;
        let mut shared = Shared::new(settings);
        let rules = shared.settings.profiles[0].mappings.clone();
        shared.engine.set_rules(rules);
        install(Arc::new(Mutex::new(shared)));
        std::thread::sleep(Duration::from_millis(500));
        take();

        let (f1, f2, f3, f4) = (122, 120, 99, 118);
        person(f1, true);
        person(f1, false);
        assert_eq!(take(), [Seen::Key(f2, true), Seen::Key(f2, false)], "remap");

        person(f3, true);
        person(f4, true);
        person(f4, false);
        person(f3, false);
        let opposite = take();
        println!("opposite keys: {opposite:?}");
        assert!(opposite.windows(2).any(|w| w == [Seen::Key(f3, false), Seen::Key(f4, true)]));

        input::key_tap(0x1E, true);
        assert_eq!(
            take(),
            [Seen::Key(56, true), Seen::Key(0, true), Seen::Key(0, false), Seen::Key(56, false)],
            "shifted key"
        );

        input::click(MouseButton::Left);
        input::click(MouseButton::Left);
        input::click(MouseButton::Right);
        assert_eq!(
            take(),
            [Seen::Click("left", 1), Seen::Click("left", 2), Seen::Click("right", 1)]
        );

        input::scroll(-2);
        let scrolled = take();
        println!("scroll: {scrolled:?}");
        assert!(matches!(scrolled[..], [Seen::Scroll(n)] if n < 0));

        let before = input::cursor_position();
        input::move_to(before.0 + 20, before.1 + 10);
        std::thread::sleep(Duration::from_millis(100));
        let moved = input::cursor_position();
        input::move_to(before.0, before.1);
        println!("cursor {before:?} -> {moved:?}");
    }

    #[test]
    #[ignore = "reads the keyboard layout"]
    fn the_layout_types_letters_as_real_keys() {
        input::prepare();
        let (a, shift) = input::stroke('a').expect("a is on every layout");
        assert_eq!(input::stroke('A').map(|s| s.0), Some(a));
        println!("a={a:#x} shift={shift} !={:?}", input::stroke('!'));
    }

    #[test]
    #[ignore = "reads and replaces the clipboard"]
    fn the_clipboard_round_trips() {
        let paste = || {
            std::process::Command::new("/usr/bin/pbpaste")
                .env("LC_CTYPE", "UTF-8")
                .output()
                .unwrap()
                .stdout
        };
        let before = paste();
        // Only plain text can be put back, so anything else is left alone.
        if before.is_empty() {
            println!("skipped: the clipboard holds no text to restore");
            return;
        }
        crate::clipboard::set_text("héllo 🎮").unwrap();
        let got = paste();
        crate::clipboard::set_text(&String::from_utf8_lossy(&before)).unwrap();
        assert_eq!(String::from_utf8(got).unwrap(), "héllo 🎮");
    }

    #[test]
    #[ignore = "looks at the desktop"]
    fn the_window_list_names_real_apps() {
        let windows = crate::window::visible();
        println!("{} windows", windows.len());
        println!("front: {}", crate::window::foreground_program());
        println!("apps: {}", running_processes().len());
        assert!(!windows.is_empty() && !running_processes().is_empty());
    }

    #[test]
    #[ignore = "moves the real cursor"]
    fn a_move_has_landed_before_the_next_step() {
        let (x, y) = mac::cursor_position();
        for step in 0..20 {
            let target = (300 + step * 17, 300 + step % 3 * 90);
            mac::move_to(target.0, target.1);
            assert_eq!(mac::cursor_position(), target, "move {step}");
        }
        mac::move_to(x, y);
    }
}
