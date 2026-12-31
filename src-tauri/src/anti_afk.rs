//! Anti-AFK: every so often, nudge the mouse and drag the camera, so a game
//! does not kick an idle player.
//!
//! It acts on whatever window is in front, and leaves the run slot alone: it can
//! stay on all day without blocking the other tools.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::sleep;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::clicker::{EscapeGuard, Rng};
use crate::input::{self, MouseButton};
use crate::runtime::Runtime;

/// How soon to look again when a nudge could not be made.
const RETRY_SECS: f64 = 15.0;

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(default, rename_all = "camelCase")]
pub struct AntiAfkSettings {
    /// The wait between movements is picked at random in this range.
    pub min_secs: u32,
    pub max_secs: u32,
    /// Small moves that go out and come back.
    pub move_mouse: bool,
    pub move_pixels: u32,
    /// A drag with the right button, which turns the camera in most games.
    pub turn_camera: bool,
    pub camera_pixels: u32,
    /// Hold W, A, S or D for a moment, which walks the character.
    pub walk: bool,
    pub walk_ms: u32,
    /// Hold off until the mouse and keyboard have been left alone this long.
    pub quiet_secs: u32,
}

impl Default for AntiAfkSettings {
    fn default() -> Self {
        Self {
            // Roblox is reported to kick after 20 idle minutes; well inside that.
            min_secs: 120,
            max_secs: 300,
            move_mouse: true,
            move_pixels: 60,
            turn_camera: true,
            camera_pixels: 350,
            // Off until chosen: outside a game it types letters.
            walk: false,
            walk_ms: 500,
            quiet_secs: 10,
        }
    }
}

static SETTINGS: Mutex<Option<AntiAfkSettings>> = Mutex::new(None);

pub fn configure(settings: AntiAfkSettings) {
    *SETTINGS.lock().unwrap() = Some(settings);
}

fn current() -> AntiAfkSettings {
    SETTINGS.lock().unwrap().unwrap_or_default()
}

/// Odd while on. Every switch moves it on, which ends the previous thread.
static GENERATION: AtomicU64 = AtomicU64::new(0);
static NUDGES: AtomicU64 = AtomicU64::new(0);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub on: bool,
    pub nudges: u64,
}

pub fn status() -> Status {
    Status {
        on: GENERATION.load(Ordering::SeqCst) % 2 == 1,
        nudges: NUDGES.load(Ordering::SeqCst),
    }
}

pub fn start(runtime: &Arc<Runtime>) {
    let now = GENERATION.load(Ordering::SeqCst);
    if now % 2 == 1
        || GENERATION.compare_exchange(now, now + 1, Ordering::SeqCst, Ordering::SeqCst).is_err()
    {
        return;
    }
    NUDGES.store(0, Ordering::SeqCst);
    let runtime = Arc::clone(runtime);
    let mine = now + 1;
    std::thread::spawn(move || watch(&runtime, mine));
}

pub fn stop() {
    let now = GENERATION.load(Ordering::SeqCst);
    if now % 2 == 1 {
        let _ = GENERATION.compare_exchange(now, now + 1, Ordering::SeqCst, Ordering::SeqCst);
    }
}

pub fn toggle(runtime: &Arc<Runtime>) {
    if status().on {
        stop();
    } else {
        start(runtime);
    }
}

fn next_wait(settings: &AntiAfkSettings, rng: &mut Rng) -> f64 {
    let low = f64::from(settings.min_secs.max(1));
    let high = f64::from(settings.max_secs).max(low);
    low + rng.next_f64() * (high - low)
}

fn watch(runtime: &Runtime, mine: u64) {
    let mut rng = Rng::from_clock();
    let started = Instant::now();
    let mut settings = current();
    let mut due = next_wait(&settings, &mut rng);
    let mut escape = EscapeGuard::default();
    let (mut down, mut presses) = (input::escape_down(), 0);

    while GENERATION.load(Ordering::SeqCst) == mine {
        // Escape three times ends it, the same way out as the clicker's.
        let is_down = input::escape_down();
        if is_down && !down {
            presses += 1;
        }
        down = is_down;
        let elapsed = started.elapsed().as_secs_f64();
        if escape.tripped(elapsed * 1_000.0, presses) {
            stop();
            break;
        }

        // A changed wait starts the countdown again.
        let latest = current();
        if (latest.min_secs, latest.max_secs) != (settings.min_secs, settings.max_secs) {
            due = elapsed + next_wait(&latest, &mut rng);
        }
        settings = latest;

        if elapsed >= due {
            let free = input::idle_ms() >= settings.quiet_secs.saturating_mul(1_000)
                && runtime.running().is_none();
            due = elapsed
                + if free {
                    nudge(&settings, &mut rng);
                    NUDGES.fetch_add(1, Ordering::SeqCst);
                    next_wait(&settings, &mut rng)
                } else {
                    RETRY_SECS
                };
        }
        sleep(Duration::from_millis(20));
    }
}

/// A whole number of pixels between `low` and `high`, to either side.
fn either_way(rng: &mut Rng, low: f64, high: f64) -> i32 {
    let size = low + rng.next_f64() * (high - low);
    (size * rng.next_signed().signum()) as i32
}

fn nudge(settings: &AntiAfkSettings, rng: &mut Rng) {
    if settings.move_mouse {
        let reach = f64::from(settings.move_pixels.min(2_000));
        for _ in 0..2 + rng.next_u64() % 3 {
            let dx = either_way(rng, reach / 6.0, reach);
            let dy = either_way(rng, reach / 12.0, reach * 2.0 / 3.0);
            glide(dx, dy);
            sleep(Duration::from_millis(80 + rng.next_u64() % 200));
            glide(-dx, -dy);
        }
    }
    if settings.turn_camera {
        let reach = f64::from(settings.camera_pixels.min(4_000));
        input::button(MouseButton::Right, true);
        sleep(Duration::from_millis(60));
        glide(either_way(rng, reach / 4.0, reach), either_way(rng, 0.0, reach / 9.0));
        sleep(Duration::from_millis(60));
        input::button(MouseButton::Right, false);
    }
    if settings.walk {
        let longest = f64::from(settings.walk_ms.clamp(50, 10_000));
        for _ in 0..1 + rng.next_u64() % 3 {
            let key = WASD[(rng.next_u64() >> 32) as usize % WASD.len()];
            input::key(key, true);
            sleep(Duration::from_secs_f64(longest * (0.3 + 0.7 * rng.next_f64()) / 1_000.0));
            input::key(key, false);
            sleep(Duration::from_millis(80 + rng.next_u64() % 200));
        }
    }
}

/// Scan codes of W, A, S and D: the same keys on any layout.
const WASD: [u16; 4] = [0x11, 0x1E, 0x1F, 0x20];

/// Relative movement in small steps; a game reads one big jump as a glitch.
fn glide(dx: i32, dy: i32) {
    const STEPS: i32 = 15;
    for step in 0..STEPS {
        let part = |total: i32| total * (step + 1) / STEPS - total * step / STEPS;
        input::move_by(part(dx), part(dy));
        sleep(Duration::from_millis(12));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_wait_stays_inside_the_chosen_range() {
        let mut rng = Rng::new(7);
        let settings = AntiAfkSettings::default();
        for _ in 0..500 {
            let wait = next_wait(&settings, &mut rng);
            assert!((120.0..=300.0).contains(&wait), "{wait}");
        }
        // A maximum below the minimum means the minimum.
        let crossed = AntiAfkSettings { min_secs: 60, max_secs: 5, ..settings };
        assert_eq!(next_wait(&crossed, &mut rng), 60.0);
    }
}
