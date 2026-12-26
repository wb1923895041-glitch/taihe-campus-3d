/* The smallest part of MQTT 3.1.1 that a room needs, over a WebSocket: connect with a last will, subscribe, publish without receipt, keep alive.
   A library for this weighs more than all the rest of src/net together. */
export type Relay = { url: string; user?: string; pass?: string };
const enc = new TextEncoder(), dec = new TextDecoder();
const str = (s: string) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
const blob = (b: Uint8Array) => [b.length >> 8, b.length & 255, ...b];
function packet(head: number, body: ArrayLike<number>) {
  const size: number[] = []; let n = body.length; do { const d = n & 127; n >>= 7; size.push(n ? d | 128 : d); } while (n);
  const out = new Uint8Array(1 + size.length + body.length); out[0] = head; out.set(size, 1); out.set(body, 1 + size.length); return out;
}

export class Mqtt {
  private ws: WebSocket | null = null; private rest = new Uint8Array(0); private beat = 0; private heard = 0; private late = 0; private over = false;
  /** the topic is subscribed and messages may go out */ ready = false;
  onReady = () => {}; onMessage = (_: Uint8Array) => {}; onClose = () => {};
  constructor(relay: Relay, private topic: string, will: Uint8Array, patience = 12000) {
    const id = 'th' + Array.from(crypto.getRandomValues(new Uint8Array(9)), b => (b % 36).toString(36)).join('');
    this.late = window.setTimeout(() => this.fail(), patience);
    let ws: WebSocket; try { ws = this.ws = new WebSocket(relay.url, 'mqtt'); } catch { setTimeout(() => this.fail()); return; }
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(packet(0x10, [...str('MQTT'), 4, 0x02 | 0x04 | (relay.user ? 0x80 : 0) | (relay.pass ? 0x40 : 0), 0, 40, ...str(id), ...str(topic), ...blob(will), ...(relay.user ? str(relay.user) : []), ...(relay.pass ? str(relay.pass) : [])]));
    ws.onmessage = e => { if (e.data instanceof ArrayBuffer) this.take(new Uint8Array(e.data)); }; ws.onerror = ws.onclose = () => this.fail();
  }
  private fail() { if (this.over) return; this.end(); this.onClose(); }
  private end() { this.over = true; this.ready = false; clearTimeout(this.late); clearInterval(this.beat); const ws = this.ws; this.ws = null; if (ws) { ws.onmessage = ws.onerror = ws.onclose = ws.onopen = null; try { ws.close(); } catch { /* never opened */ } } }
  private take(b: Uint8Array) {
    this.heard = performance.now(); if (this.rest.length) { const j = new Uint8Array(this.rest.length + b.length); j.set(this.rest); j.set(b, this.rest.length); b = j; } let at = 0;
    while (!this.over && b.length - at >= 2) {
      let n = 0, k = 1, shift = 0, d = 128; while (d & 128 && shift < 28) { if (at + k >= b.length) { d = -1; break; } d = b[at + k++]; n |= (d & 127) << shift; shift += 7; }
      if (d === -1 || b.length - at < k + n) break; if (n > 65536) { this.fail(); return; } this.got(b[at], b.subarray(at + k, at + k + n)); at += k + n;
    }
    this.rest = b.slice(at);
  }
  private got(head: number, b: Uint8Array) {
    const kind = head >> 4;
    if (kind === 2) { if (b[1] !== 0) { this.fail(); return; } this.ws?.send(packet(0x82, [0, 1, ...str(this.topic), 0])); }
    if (kind === 9) { if (b[2] === 0x80) { this.fail(); return; } this.ready = true; clearTimeout(this.late); this.beat = window.setInterval(() => { if (performance.now() - this.heard > 60000) this.fail(); else this.ws?.send(packet(0xc0, [])); }, 18000); this.onReady(); }
    if (kind === 3) { const l = b[0] << 8 | b[1], from = 2 + l + (head & 6 ? 2 : 0); if (from <= b.length && dec.decode(b.subarray(2, 2 + l)) === this.topic) this.onMessage(b.slice(from)); }
  }
  /** the relay sends us back our own messages too: silence means that the line is dead, whatever the browser believes */
  check() { if (this.ready && performance.now() - this.heard > 8000) this.fail(); }
  /** what waits to be sent; when the line is slow it is better to leave out a picture than to send it late */ get queue() { return this.ws?.bufferedAmount ?? 0; }
  send(data: Uint8Array) { if (!this.ready || !this.ws) return; const t = str(this.topic), body = new Uint8Array(t.length + data.length); body.set(t); body.set(data, t.length); this.ws.send(packet(0x30, body)); }
  /** leaves properly: the last will is not sent */
  close() { if (this.over) return; if (this.ready) this.ws?.send(packet(0xe0, [])); this.end(); }
}
