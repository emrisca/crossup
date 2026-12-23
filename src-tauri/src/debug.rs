//! Watching a macro run: which block it is on, and stepping through it.
//!
//! Module state, like the recorder's: one run owns the desktop at a time, so
//! there is only ever one macro to watch.
//!
//! While paused, F8 runs the next block and F9 runs the rest. They are read
//! from the keyboard rather than the window, so the program the macro types
//! into keeps the focus.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use serde::Serialize;
use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_F8, VK_F9};

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct DebugView {
    /// The block being run, or about to be: `2.then.0`. Empty when idle.
    pub path: String,
    pub stepping: bool,
    pub paused: bool,
    #[serde(skip)]
    advance: bool,
}

static STATE: Mutex<DebugView> = Mutex::new(DebugView {
    path: String::new(),
    stepping: false,
    paused: false,
    advance: false,
});

fn state() -> MutexGuard<'static, DebugView> {
    STATE.lock().unwrap_or_else(|error| error.into_inner())
}

/// Called as a run starts and again, with `false`, when it ends.
pub fn reset(stepping: bool) {
    *state() = DebugView {
        stepping,
        ..DebugView::default()
    };
}

pub fn view() -> DebugView {
    state().clone()
}

pub fn step() {
    state().advance = true;
}

pub fn resume() {
    let mut debug = state();
    debug.stepping = false;
    debug.advance = true;
}

fn down(key: u16) -> bool {
    // The high bit is "held right now".
    unsafe { GetAsyncKeyState(i32::from(key)) < 0 }
}

/// A block is about to run. Waits here when stepping; false means stopped.
pub fn enter(path: &str, stop: &AtomicBool) -> bool {
    {
        let mut debug = state();
        debug.path = path.to_string();
        if !debug.stepping {
            return true;
        }
        debug.paused = true;
    }
    // Only a fresh press counts, so holding F8 does not race through.
    let mut was_next = down(VK_F8.0);
    let mut was_rest = down(VK_F9.0);
    loop {
        if stop.load(Ordering::Relaxed) {
            return false;
        }
        let next = down(VK_F8.0);
        let rest = down(VK_F9.0);
        let mut debug = state();
        if rest && !was_rest {
            debug.stepping = false;
            debug.advance = true;
        }
        if debug.advance || (next && !was_next) {
            debug.advance = false;
            debug.paused = false;
            return true;
        }
        drop(debug);
        was_next = next;
        was_rest = rest;
        std::thread::sleep(Duration::from_millis(20));
    }
}
