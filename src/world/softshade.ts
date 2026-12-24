import * as THREE from 'three';

/* Sun and shade inside the rooms. The engine turns five samples by a noise that stays where it is on the screen, which shows as a net of dots
   along every edge, and compares them all with one depth, which draws stripes on table tops. Here sixteen samples lie on a fixed grid
   with weights that fade outwards, and each is compared with the depth the lit surface itself has at that spot. */
const CHUNK = THREE.ShaderChunk.shadowmap_pars_fragment, FIVE = /float phi\s*=\s*interleavedGradientNoise[\s\S]*?\*\s*0?\.2\s*;/; // the first of them: sun lamps
const SOFT = /* glsl */ `vec2 texel = 1.0 / shadowMapSize; vec3 along = dFdx( shadowCoord.xyz ), up = dFdy( shadowCoord.xyz ); float area = along.x * up.y - along.y * up.x;
				vec2 lean = abs( area ) > 1e-14 ? vec2( up.y * along.z - along.y * up.z, along.x * up.z - up.x * along.z ) / area : vec2( 0.0 );
				vec2 most = vec2( 0.0009 ) / texel; lean = clamp( lean, -most, most ); // at the outline of a thing the slope means nothing
				float sum = 0.0, all = 0.0;
				for ( int i = 0; i < 16; i ++ ) { vec2 o = ( vec2( float( i % 4 ), float( i / 4 ) ) - 1.5 ) * 1.15; float w = 1.0 - length( o ) / 2.9; o *= texel; sum += w * texture( shadowMap, vec3( shadowCoord.xy + o, shadowCoord.z + dot( lean, o ) ) ); all += w; }
				shadow = sum / all;`;
const PARS = FIVE.test(CHUNK) ? CHUNK.replace(FIVE, SOFT) : null;
if (!PARS) console.warn('soft shade: the engine\'s shadow code has changed, rooms keep the usual edges');

/** call last: earlier changes to the material's program are kept */
export function softShade<T extends THREE.Material>(m: T): T {
  if (!PARS) return m; const before = m.onBeforeCompile, key = m.customProgramCacheKey, own = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey');
  m.onBeforeCompile = (sh, r) => { before.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <shadowmap_pars_fragment>', PARS); };
  m.customProgramCacheKey = () => (own ? key.call(m) : before.toString()) + '|soft'; return m;
}
