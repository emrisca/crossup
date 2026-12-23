//! How a run types, worked out before the first keystroke: a list of keys and
//! waits that the driver plays back. Keeping it apart from the keyboard means a
//! test can replay the list into a string and check the text comes out right,
//! however many mistakes were made on the way.

use crate::typer::{
    drift_for, long_sentence_gap, typo_burst, wrong_for, Roll, TyperSettings, THINK_MIN_SECS,
};

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Action {
    Char(char),
    Backspace,
    /// Ctrl+Backspace.
    WordBack,
    Left,
    Delete,
    /// Ctrl+End.
    End,
    Wait(f64),
    Think(f64),
    /// One character of the draft is now out.
    Done,
}

const ROWS: [&str; 4] = ["1234567890", "qwertyuiop", "asdfghjkl;", "zxcvbnm,./"];
/// The finger each column belongs to, left little to right little.
const FINGERS: [u8; 10] = [0, 1, 2, 3, 3, 4, 4, 5, 6, 7];
const COMMON_PAIRS: [&str; 30] = [
    "th", "he", "in", "er", "an", "re", "on", "at", "en", "nd", "ti", "es", "or", "te", "of", "ed",
    "is", "it", "al", "ar", "st", "to", "nt", "ng", "se", "ha", "as", "ou", "io", "le",
];
const COMMON_WORDS: [&str; 40] = [
    "the", "be", "to", "of", "and", "a", "in", "that", "have", "i", "it", "for", "not", "on",
    "with", "he", "as", "you", "do", "at", "this", "but", "his", "by", "from", "they", "we", "say",
    "her", "she", "or", "an", "will", "my", "one", "all", "would", "there", "their", "is",
];
/// The word reached for first, beside the one the draft actually says.
const SECOND_THOUGHTS: [(&str, &str); 32] = [
    ("big", "large"), ("because", "since"), ("but", "though"), ("also", "too"), ("use", "try"),
    ("show", "tell"), ("help", "assist"), ("get", "grab"), ("very", "really"), ("good", "great"),
    ("think", "feel"), ("start", "begin"), ("need", "want"), ("make", "create"), ("small", "little"),
    ("many", "several"), ("about", "around"), ("maybe", "perhaps"), ("now", "today"),
    ("end", "finish"), ("find", "locate"), ("give", "offer"), ("keep", "hold"), ("look", "glance"),
    ("fix", "repair"), ("check", "verify"), ("fast", "quick"), ("hard", "tough"),
    ("important", "key"), ("problem", "issue"), ("idea", "thought"), ("so", "and"),
];

fn key_of(character: char) -> Option<(usize, usize)> {
    let lower = character.to_ascii_lowercase();
    ROWS.iter()
        .enumerate()
        .find_map(|(row, keys)| keys.find(lower).map(|column| (row, column)))
}

/// How much longer (or shorter) than usual this letter takes after that one.
pub fn pair_factor(before: char, next: char) -> f64 {
    let pair: String = [before, next].iter().collect::<String>().to_ascii_lowercase();
    let shift = if next.is_uppercase() { 1.2 } else { 1.0 };
    if COMMON_PAIRS.contains(&pair.as_str()) {
        return 0.65 * shift;
    }
    let base = match (key_of(before), key_of(next)) {
        _ if next == ' ' => 0.95,
        (Some((r1, c1)), Some((r2, c2))) => {
            let (a, b) = (FINGERS[c1], FINGERS[c2]);
            let stretch = if r2 == 0 { 1.25 } else { 1.0 };
            stretch
                * if (r1, c1) == (r2, c2) {
                    0.9
                } else if a == b {
                    1.45
                } else if (a < 4) != (b < 4) {
                    0.85
                } else {
                    1.15 + 0.1 * (r1 as f64 - r2 as f64).abs()
                }
        }
        _ if before == ' ' => 1.0,
        _ => 1.35,
    };
    base * shift
}

/// Short common words are rushed; long ones and ones with digits are not.
pub fn word_factor(word: &str) -> f64 {
    let plain: String = word
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect::<String>()
        .to_ascii_lowercase();
    if plain.chars().any(|c| c.is_ascii_digit()) {
        1.4
    } else if COMMON_WORDS.contains(&plain.as_str()) {
        0.72
    } else if plain.chars().count() > 8 {
        1.25
    } else {
        1.0
    }
}

fn blend(factor: f64, strength: f64) -> f64 {
    1.0 + (factor - 1.0) * strength.clamp(0.0, 1.0)
}

/// The wrong key from the row above or below.
fn other_row(character: char, roll: f64) -> Option<char> {
    let (row, column) = key_of(character)?;
    if !character.is_ascii_alphabetic() {
        return None;
    }
    let next = if row == 3 || (row == 2 && roll < 0.5) { row - 1 } else { row + 1 };
    let wrong = ROWS[next].chars().nth(column).filter(char::is_ascii_alphabetic)?;
    Some(if character.is_uppercase() { wrong.to_ascii_uppercase() } else { wrong })
}

/// What a mistake at `at` puts on screen, and which character of the draft the
/// typist believes comes next.
fn mistake(chars: &[char], at: usize, mix: &[u32; 6], roll: &mut Roll) -> (Vec<char>, usize) {
    let current = chars[at];
    let next = chars.get(at + 1).copied().filter(|c| c.is_alphabetic());
    let fits = [
        true,
        next.is_some_and(|c| c != current) && current.is_alphabetic(),
        current.is_alphabetic(),
        next.is_some_and(|c| c != current),
        // A Shift held one letter too long: "THe".
        at > 0 && chars[at - 1].is_uppercase() && current.is_lowercase(),
        other_row(current, 0.0).is_some(),
    ];
    let total: u32 = (0..6).filter(|&i| fits[i]).map(|i| mix[i]).sum();
    let mut pick = (roll.next() * f64::from(total.max(1))) as u32;
    let kind = (0..6)
        .filter(|&i| fits[i])
        .find(|&i| match pick.checked_sub(mix[i]) {
            Some(left) => {
                pick = left;
                false
            }
            None => true,
        })
        .unwrap_or(0);
    match kind {
        1 => (vec![next.unwrap_or(current), current], at + 2),
        2 => (vec![current, current], at + 1),
        3 => (vec![next.unwrap_or(current)], at + 2),
        4 => (current.to_uppercase().collect(), at + 1),
        5 => (other_row(current, roll.next()).into_iter().collect(), at + 1),
        _ => {
            let burst = typo_burst(chars, at, roll.next());
            let wrong = (0..burst).map(|i| wrong_for(chars[at + i], roll.next())).collect();
            (wrong, at + burst)
        }
    }
}

struct Script<'a> {
    actions: Vec<Action>,
    roll: &'a mut Roll,
    char_ms: f64,
}

impl Script<'_> {
    fn wait(&mut self, low: f64, high: f64) {
        let ms = low + self.roll.next() * (high - low);
        self.actions.push(Action::Wait(ms));
    }

    fn keys(&mut self, key: Action, times: usize) {
        for _ in 0..times {
            self.actions.push(key);
            self.wait(self.char_ms * 0.5, self.char_ms * 1.1);
        }
    }

    fn say(&mut self, text: &[char]) {
        for &character in text {
            self.actions.push(Action::Char(character));
            self.wait(self.char_ms * 0.8, self.char_ms * 1.25);
        }
    }

    /// Go back over the line to a mistake left standing, swap it and jump home.
    fn go_back(&mut self, chars: &[char], at: usize, typed: usize) {
        for _ in 0..(typed - at) {
            self.actions.push(Action::Left);
            self.wait(14.0, 26.0);
        }
        self.wait(220.0, 420.0);
        self.actions.push(Action::Delete);
        self.wait(self.char_ms * 0.6, self.char_ms);
        self.actions.push(Action::Char(chars[at]));
        self.wait(self.char_ms * 0.6, self.char_ms);
        self.actions.push(Action::End);
        self.wait(180.0, 300.0);
    }
}

/// Where the word holding `at` begins, if the line so far lets Ctrl+Backspace
/// take exactly that word in any editor: letters only, after a space.
fn clean_word_start(chars: &[char], at: usize) -> Option<usize> {
    let start = chars[..at].iter().rposition(|c| !c.is_ascii_alphabetic()).map_or(0, |i| i + 1);
    (start == 0 || chars[start - 1] == ' ').then_some(start)
}

/// The whole run. `steady` is for a deadline: the pace is kept exactly, so
/// nothing that bends the rhythm applies.
pub fn script(chars: &[char], settings: &TyperSettings, char_ms: f64, steady: bool, roll: &mut Roll) -> Vec<Action> {
    let typo = settings.typo();
    let mix = settings.typo_mix();
    let spread = if steady { 0.0 } else { settings.pace_variation() };
    let think = settings.pausing().then(|| settings.think_max());
    let mut s = Script { actions: Vec::new(), roll, char_ms };
    let mut drift = 1.0;
    let mut word = 1.0;
    // Words left in the current quick or slow spell, and how quick it is.
    let (mut spell, mut burst) = (0u32, 1.0);
    let mut words_since_pause = 0u32;
    let mut next_gap = long_sentence_gap(s.roll);
    let mut deferred: Option<(usize, u32)> = None;
    let mut index = 0;

    while index < chars.len() {
        let character = chars[index];
        let starts_word = !character.is_whitespace() && (index == 0 || chars[index - 1].is_whitespace());
        if index == 0 || chars[index - 1].is_whitespace() {
            drift = drift_for(s.roll.next(), spread);
        }
        if starts_word {
            let text: String = chars[index..].iter().take_while(|c| !c.is_whitespace()).collect();
            word = if steady { 1.0 } else { blend(word_factor(&text), settings.word_familiarity) };
            if spell == 0 {
                spell = 2 + (s.roll.next() * 4.0) as u32;
                let quick = burst >= 1.0;
                let size = if steady { 0.0 } else { settings.burstiness.clamp(0.0, 1.0) };
                burst = if quick { 1.0 - 0.35 * size } else { 1.0 + 0.35 * size };
            }
            spell -= 1;
        }

        if let Some((at, left)) = deferred {
            if left == 0 || character == '\n' {
                s.go_back(chars, at, index);
                deferred = None;
            }
        }

        // A different word first, then the one that was meant.
        if starts_word && settings.second_thoughts > 0.0 {
            let meant: String = chars[index..].iter().take_while(|c| c.is_ascii_alphabetic()).collect();
            let lower = meant.to_ascii_lowercase();
            if let Some((_, other)) = SECOND_THOUGHTS.iter().find(|(said, _)| *said == lower) {
                if s.roll.next() < settings.second_thoughts.clamp(0.0, 1.0) {
                    let mut other: Vec<char> = other.chars().collect();
                    if character.is_uppercase() {
                        other[0] = other[0].to_ascii_uppercase();
                    }
                    s.say(&other);
                    s.wait(500.0, 1_300.0);
                    s.keys(Action::Backspace, other.len());
                    s.wait(120.0, 300.0);
                }
            }
        }

        let mut sent = false;
        if character.is_alphanumeric() && s.roll.next() < typo {
            if settings.typo_defer && deferred.is_none() {
                let wrong = wrong_for(character, s.roll.next());
                s.actions.push(Action::Char(wrong));
                deferred = Some((index, 1 + ((s.roll.next() * 3.0) as u32).min(2)));
                sent = true;
            } else {
                let (wrong, resume) = mistake(chars, index, &mix, s.roll);
                s.say(&wrong);
                // Sometimes a few more letters go out before it is noticed.
                let mut run_on: Vec<char> = Vec::new();
                if s.roll.next() < settings.notice_late.clamp(0.0, 1.0) {
                    let more = 1 + (s.roll.next() * 4.0) as usize;
                    run_on = chars
                        .iter()
                        .skip(resume)
                        .take(more)
                        .take_while(|c| !matches!(c, '\n' | '\t'))
                        .copied()
                        .collect();
                    s.say(&run_on);
                }
                s.wait(char_ms * 0.8, char_ms * 2.0);
                let whole_word = clean_word_start(chars, index).filter(|_| {
                    wrong.iter().chain(&run_on).all(char::is_ascii_alphabetic)
                });
                match whole_word {
                    Some(start) if s.roll.next() < settings.word_delete.clamp(0.0, 1.0) => {
                        s.actions.push(Action::WordBack);
                        s.wait(180.0, 350.0);
                        let again = chars[start..index].to_vec();
                        s.say(&again);
                    }
                    _ => {
                        s.keys(Action::Backspace, wrong.len() + run_on.len());
                        s.wait(150.0, 320.0);
                    }
                }
            }
        }
        if !sent {
            s.actions.push(Action::Char(character));
        }
        s.actions.push(Action::Done);

        if matches!(character, '.' | '!' | '?') && chars.get(index + 1).map_or(true, |c| c.is_whitespace()) {
            if let Some((_, left)) = deferred.as_mut() {
                *left = left.saturating_sub(1);
            }
        }

        let mut gap = char_ms * drift * (1.0 - spread + s.roll.next() * spread * 2.0);
        if !steady {
            if let Some(&next) = chars.get(index + 1) {
                gap *= blend(pair_factor(character, next), settings.pair_timing);
            }
            gap *= word * burst;
            // Tiring shows over a long draft, not a short one.
            let length = (chars.len() as f64 / 1_500.0).min(1.0);
            gap *= 1.0 + settings.fatigue.clamp(0.0, 0.5) * length * index as f64 / chars.len() as f64;
        }
        s.actions.push(Action::Wait(gap));

        // Punctuation beats and thinking both land once the space is out.
        if character.is_whitespace() && index > 0 {
            let before = chars[index - 1];
            if matches!(before, ',' | ';' | ':') && settings.comma_pause_ms > 0 {
                let ms = f64::from(settings.comma_pause_ms.min(5_000));
                s.wait(ms * 0.6, ms * 1.4);
            }
            if character == '\n' && before == '\n' && settings.paragraph_pause_ms > 0 {
                let ms = f64::from(settings.paragraph_pause_ms.min(30_000));
                s.wait(ms * 0.6, ms * 1.4);
            }
            if let Some(longest) = think {
                let ended = matches!(before, '.' | '!' | '?');
                words_since_pause += 1;
                let due = (ended && settings.think_after_sentence)
                    || (!ended && settings.think_in_long_sentence && words_since_pause >= next_gap);
                if due {
                    words_since_pause = 0;
                    next_gap = long_sentence_gap(s.roll);
                    let held = THINK_MIN_SECS + s.roll.next() * (longest - THINK_MIN_SECS);
                    s.actions.push(Action::Think(held * 1_000.0));
                }
            }
        }
        index += 1;
    }
    if let Some((at, _)) = deferred {
        s.go_back(chars, at, chars.len());
    }
    s.actions
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What a plain text box would hold after the run.
    fn play(actions: &[Action]) -> String {
        let mut text: Vec<char> = Vec::new();
        let mut caret = 0;
        for action in actions {
            match *action {
                Action::Char(c) => {
                    text.insert(caret, c);
                    caret += 1;
                }
                Action::Backspace => {
                    caret -= 1;
                    text.remove(caret);
                }
                Action::WordBack => {
                    while caret > 0 && text[caret - 1].is_ascii_alphabetic() {
                        caret -= 1;
                        text.remove(caret);
                    }
                }
                Action::Left => caret -= 1,
                Action::Delete => {
                    text.remove(caret);
                }
                Action::End => caret = text.len(),
                _ => {}
            }
        }
        text.into_iter().collect()
    }

    #[test]
    fn however_many_mistakes_the_draft_comes_out_right() {
        let draft = "The big problem, I think, is that we need to start now.\n\nAlso: 42 things \
                     HERE because \"quotes\" and\ttabs make it very hard. So check it, fix it.";
        let chars: Vec<char> = draft.chars().collect();
        for defer in [false, true] {
            let settings = TyperSettings {
                typo_rate: 0.25,
                typo_defer: defer,
                typo_swap: 10,
                typo_double: 10,
                typo_skip: 10,
                typo_shift: 10,
                typo_row: 10,
                notice_late: 0.6,
                word_delete: 0.6,
                second_thoughts: 0.8,
                comma_pause_ms: 300,
                paragraph_pause_ms: 900,
                pair_timing: 1.0,
                word_familiarity: 1.0,
                burstiness: 1.0,
                fatigue: 0.3,
                ..TyperSettings::default()
            };
            let mut roll = Roll::seeded();
            for _ in 0..400 {
                let actions = script(&chars, &settings, 80.0, false, &mut roll);
                assert_eq!(play(&actions), draft);
                let done = actions.iter().filter(|a| **a == Action::Done).count();
                assert_eq!(done, chars.len());
            }
        }
    }

    #[test]
    fn common_pairs_are_quicker_than_same_finger_reaches() {
        assert!(pair_factor('t', 'h') < 1.0);
        assert!(pair_factor('d', 'e') > 1.3);
        assert!(word_factor("the") < 1.0 && word_factor("extraordinary") > 1.0);
    }
}
