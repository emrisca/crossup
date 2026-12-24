//! The keyboard and mouse hook: what both platforms share. The hook itself,
//! and sending keys, live in `hook/windows.rs` and `hook/macos.rs`.

use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use crate::config::Settings;
use crate::socd::{Action, Engine};

#[cfg(windows)]
#[path = "hook/windows.rs"]
mod os;
#[cfg(target_os = "macos")]
#[path = "hook/macos.rs"]
mod os;
pub use os::{install, running_processes};

/// Everything the hook thread and the UI both touch.
pub struct Shared {
    pub settings: Settings,
    pub engine: Engine,
    pub program: String,
    pub installed: bool,
    pub log: Vec<String>,
    pub(super) last_probe: Instant,
}

impl Shared {
    pub fn new(settings: Settings) -> Self {
        let mut engine = Engine::new();
        if let Some(profile) = settings.profile_for("") {
            engine.set_rules(profile.mappings.clone());
        }
        Self {
            settings,
            engine,
            program: String::new(),
            installed: false,
            log: Vec::new(),
            last_probe: Instant::now() - Duration::from_secs(5),
        }
    }

    pub fn note(&mut self, line: String) {
        if !self.settings.debug {
            return;
        }
        self.log.push(line);
        if self.log.len() > 200 {
            self.log.remove(0);
        }
    }

    /// Switch the engine to the profile that matches the foreground program.
    pub fn retarget(&mut self, program: &str) -> Vec<Action> {
        self.program = program.to_string();
        let mappings = self
            .settings
            .profile_for(program)
            .map(|profile| profile.mappings.clone())
            .unwrap_or_default();
        if mappings == self.engine.rules() {
            return Vec::new();
        }
        self.engine.set_rules(mappings)
    }
}

/// The hook's state, as everything that needs it holds it.
pub type SharedState = Arc<Mutex<Shared>>;

pub(super) static SHARED: OnceLock<SharedState> = OnceLock::new();

/// Release or press keys from outside the hook thread (a pause, a profile edit).
pub fn send_public(actions: &[Action]) {
    os::send(actions);
}

/// The executable name of the window in front, e.g. `Overwatch.exe`.
///
/// The window side lives in `window`, so the hook and the macro blocks answer
/// this question from the same code.
pub fn foreground_program() -> String {
    crate::window::foreground_program()
}
