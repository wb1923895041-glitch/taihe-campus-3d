/* Shows a photograph with real depth: every pixel sits at the distance measured in the 3D campus, so the
   view shifts like a camera moving a few tens of centimetres. Larger moves uncover ground the picture does not
   show, and the filler smears around the golden ball, the roof line and the window bars. Falls back to the flat picture when WebGL is missing. */
(() => {
  const FS = `precision highp float; varying vec2 v; uniform sampler2D P, Z; uniform vec2 cover; uniform vec3 cam;
  const float ASPECT = 16.0 / 9.0, F = 1.025, PIVOT = 0.2;
  // where the ray through p meets the picture if the surface there lies at disparity d (6 m / distance)
  vec2 at(vec2 p, float d){ return p * (1.0 - cam.z * F * (d - PIVOT) / 6.0) + cam.xy * F * (d - PIVOT) / 6.0; }
  vec2 uv(vec2 s){ return clamp(vec2(s.x / ASPECT + 0.5, 0.5 - s.y), 0.001, 0.999); }
  float disp(vec2 s){ return texture2D(Z, uv(s)).r; }
  void main(){
    vec2 p = v * cover * 0.5 * 0.94; p.x *= ASPECT;
    const int N = 56; float top = 0.62, dt = top / float(N), d = top, prev = top; vec2 s = at(p, d); bool hit = false;
    for (int i = 0; i < N; i++) { s = at(p, d); if (disp(s) >= d) { hit = true; break; } prev = d; d -= dt; }
    float a = max(d, 0.0), b = prev;
    if (hit) for (int i = 0; i < 6; i++) { float m = (a + b) * 0.5; if (disp(at(p, m)) >= m) a = m; else b = m; }
    s = at(p, a);
    // uncovered gap behind an edge: extend the background, not the object in front
    if (disp(s) - a > 0.02) { vec2 back = at(p, b) - s; s = at(p, b) + (length(back) > 1e-6 ? normalize(back) : vec2(0.0)) * 0.004; }
    gl_FragColor = texture2D(P, uv(s));
  }`;
  const load = {}, script = id => (load[id] ??= new Promise((ok, no) => { const s = document.createElement('script'); s.src = `depth/${id}.js`; s.onload = () => ok(window.DEPTH[id]); s.onerror = no; document.head.append(s); }));
  const image = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

  window.photo3d = (host, id, after) => {
    const cv = document.createElement('canvas'); cv.className = 'photo3d'; cv.setAttribute('aria-hidden', 'true');
    after ? after.after(cv) : host.append(cv);
    let dead = false, seen = false, raf = 0, gl = null, io = null; const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const want = { x: 0, y: 0, z: still ? 0 : 0.3 }, now = { x: 0, y: 0, z: 0 }; let touched = -1e9;
    (async () => {
      const src = await script(id), [photo, depth] = await Promise.all([image(src.photo), image(src.depth)]); if (dead) return;
      gl = cv.getContext('webgl', { antialias: false, alpha: false }); if (!gl) return cv.remove();
      const pr = gl.createProgram();
      for (const [t, c] of [[gl.VERTEX_SHADER, 'attribute vec2 q; varying vec2 v; void main(){ v = q; gl_Position = vec4(q, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(t); gl.shaderSource(s, c); gl.compileShader(s); gl.attachShader(pr, s); }
      gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(pr)); return cv.remove(); }
      gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'q');
      gl.vertexAttribPointer(gl.getAttribLocation(pr, 'q'), 2, gl.FLOAT, false, 0, 0);
      [photo, depth].forEach((im, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); });
      const U = n => gl.getUniformLocation(pr, n), cover = U('cover'), cam = U('cam'); gl.uniform1i(U('P'), 0); gl.uniform1i(U('Z'), 1);
      let last = performance.now();
      const frame = t => {
        raf = 0; if (dead || !seen) return;
        const k = 1 - Math.exp(-Math.min(0.1, (t - last) / 1000) * 2.6); last = t;
        if (t - touched > 3500 && !still) { want.x = Math.sin(t / 5200) * 0.28; want.y = Math.sin(t / 7900) * 0.08; }
        for (const a of ['x', 'y', 'z']) now[a] += (want[a] - now[a]) * (a === 'z' ? k * 0.35 : k);
        const r = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
        const q = w / h / (16 / 9); gl.uniform2f(cover, Math.min(1, q), Math.min(1, 1 / q)); gl.uniform3f(cam, now.x, now.y, now.z); gl.drawArrays(gl.TRIANGLES, 0, 3);
        cv.classList.add('ready'); raf = requestAnimationFrame(frame);
      };
      io = new IntersectionObserver(e => { seen = e[e.length - 1].isIntersecting; if (seen && !raf && !dead) { last = performance.now(); raf = requestAnimationFrame(frame); } });
      io.observe(cv);
    })().catch(() => cv.remove());
    const move = e => { if (still) return; const r = host.getBoundingClientRect(); touched = performance.now(); want.x = ((e.clientX - r.left) / r.width - 0.5) * 0.7; want.y = (0.5 - (e.clientY - r.top) / r.height) * 0.26; };
    host.addEventListener('pointermove', move);
    return { stop() { dead = true; if (raf) cancelAnimationFrame(raf); io?.disconnect(); host.removeEventListener('pointermove', move); gl?.getExtension('WEBGL_lose_context')?.loseContext(); gl = null; cv.remove(); }, set(x, y, z) { touched = 1e12; Object.assign(want, { x, y, z }); Object.assign(now, { x, y, z }); } };
  };
})();
