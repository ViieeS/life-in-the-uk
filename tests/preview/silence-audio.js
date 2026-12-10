// For checking the app by hand or by an agent in the dev server's browser: sound goes to a log, not the speakers.
// Load it after each page load and before the first tap (the app creates its AudioContext on the first sound):
//   await import("/tests/preview/silence-audio.js")
// Then window.__sounds lists every sound started: [{ sound: "right", seconds: 0.29, peak: 0.71 }, …].
// A peak above zero shows the file decoded to real audio, not silence.

const sounds = (window.__sounds = []);
const urls = new WeakMap(); // fetched bytes → the URL they came from
const names = new WeakMap(); // decoded buffer → sound name

const arrayBuffer = Response.prototype.arrayBuffer;
Response.prototype.arrayBuffer = async function () {
  const bytes = await arrayBuffer.call(this);
  urls.set(bytes, this.url);
  return bytes;
};
// The app decodes a copy of the bytes, so the copy keeps the URL too.
const slice = ArrayBuffer.prototype.slice;
ArrayBuffer.prototype.slice = function (...args) {
  const copy = slice.apply(this, args);
  if (urls.has(this)) urls.set(copy, urls.get(this));
  return copy;
};

const Speakers = window.AudioContext;
window.AudioContext = class extends Speakers {
  // A gain node connected to nothing: the graph runs, nothing reaches the speakers.
  #sink = this.createGain();
  get destination() {
    return this.#sink;
  }
  async decodeAudioData(bytes, ...rest) {
    const url = urls.get(bytes) ?? "";
    const buffer = await super.decodeAudioData(bytes, ...rest);
    names.set(buffer, url.match(/([\w-]+?)(-[\w]{8})?\.wav/)?.[1] ?? url);
    return buffer;
  }
};

const start = AudioBufferSourceNode.prototype.start;
AudioBufferSourceNode.prototype.start = function (...args) {
  const b = this.buffer;
  const peak = b ? Math.max(...Array.from(b.getChannelData(0), Math.abs)) : 0;
  sounds.push({ sound: names.get(b), seconds: b && Math.round(b.duration * 100) / 100, peak: Math.round(peak * 100) / 100 });
  return start.apply(this, args);
};
