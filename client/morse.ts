/**
 * Play a callsign in Morse code with the Web Audio API: a 600 Hz tone at
 * 20 words per minute (a dot lasts 1200 / 20 = 60 ms), with short ramps so
 * that the tone does not click.
 */
const MORSE: { [c: string]: string } = {
    A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..",
    J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.",
    S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-", Y: "-.--", Z: "--..",
    0: "-----", 1: ".----", 2: "..---", 3: "...--", 4: "....-", 5: ".....", 6: "-....",
    7: "--...", 8: "---..", 9: "----.", "/": "-..-.",
};

const WPM = 20;
const TONE = 600;
let ctx: AudioContext | null = null;
let playing: { gain: GainNode; osc: OscillatorNode } | null = null;

export function stopMorse() {
    if (playing) {
        try {
            playing.osc.stop();
        } catch { /* already stopped */ }
        playing.gain.disconnect();
        playing = null;
    }
}

/** plays the text; returns its duration in seconds (0 if nothing to play) */
export function playMorse(text: string): number {
    stopMorse();
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) {
        return 0;
    }
    ctx = ctx || new Ctx();
    if (ctx.state === "suspended") {
        ctx.resume();
    }
    const unit = 1.2 / WPM;
    const ramp = 0.005;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = TONE;
    gain.gain.value = 0;
    osc.connect(gain).connect(ctx.destination);
    const start = ctx.currentTime + 0.05;
    let t = start;
    for (const c of text.toUpperCase()) {
        const code = MORSE[c];
        if (!code) {
            continue;
        }
        for (const s of code) {
            const len = s === "." ? unit : 3 * unit;
            gain.gain.setValueAtTime(0, t);
            gain.gain.linearRampToValueAtTime(0.5, t + ramp);
            gain.gain.setValueAtTime(0.5, t + len - ramp);
            gain.gain.linearRampToValueAtTime(0, t + len);
            t += len + unit; // one unit between the signs of a letter
        }
        t += 2 * unit; // three units between letters
    }
    if (t === start) {
        return 0;
    }
    osc.start(start);
    osc.stop(t);
    playing = { gain, osc };
    osc.onended = () => {
        if (playing && playing.osc === osc) {
            gain.disconnect();
            playing = null;
        }
    };
    return t - ctx.currentTime;
}
