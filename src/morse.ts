/** International Morse code (ITU-R M.1677) of the characters of a callsign */
export const MORSE: { [c: string]: string } = {
    A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..",
    J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.",
    S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-", Y: "-.--", Z: "--..",
    0: "-----", 1: ".----", 2: "..---", 3: "...--", 4: "....-", 5: ".....", 6: "-....",
    7: "--...", 8: "---..", 9: "----.", "/": "-..-.",
};

/** "F4ABC" -> "··−· ····− ·− −··· −·−·" */
export function toMorse(text: string): string {
    return [...text.toUpperCase()].map((c) => MORSE[c] || "").filter((m) => m)
        .map((m) => m.replace(/\./g, "·").replace(/-/g, "−")).join(" ");
}
