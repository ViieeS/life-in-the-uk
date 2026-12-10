import { useEffect, useState } from "preact/hooks";
import { canSpeak, onSpeaking, readAloud, speak, stopSpeaking } from "../lib/speech";
import { Icon } from "./Icon";

/**
 * The speaker button beside a question: reads it on a tap, and on its own as it appears when reading aloud is on in
 * Settings. While it reads, the button lights up and a second tap stops it. Leaving the question stops the reading, so
 * the next one doesn't start under the end of the last.
 */
export function ReadAloud({ text }: { text: string }) {
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => onSpeaking(setSpeaking), []);
  useEffect(() => {
    readAloud(text);
    return stopSpeaking;
  }, [text]);
  if (!canSpeak()) return null;
  return (
    <button
      class={speaking ? "speak speaking" : "speak"}
      aria-label={speaking ? "Stop reading" : "Read the question aloud"}
      aria-pressed={speaking}
      onClick={() => (speaking ? stopSpeaking() : speak(text))}
    >
      <Icon name="speak" />
    </button>
  );
}
