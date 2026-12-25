import * as THREE from 'three';

/* Pictures are unpacked beside the page and turned over there as well: to turn one over on its way to the graphics card costs the page
   five times as long. What reaches the card is the same to the last bit. */

const open = async (uri: string) => {
  const im = new Image(), there = new Promise<void>((ok, no) => { im.onload = () => ok(); im.onerror = no; }); im.src = uri; await there;
  await Promise.race([im.decode(), new Promise(r => setTimeout(r, 2500))]); /* decode() never ends while the tab is in the background */ return im;
};
/** unpacked and upside down; the plain picture where the browser cannot do that */
const unpack = async (uri: string) => {
  try { return await createImageBitmap(await (await fetch(uri)).blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch { return open(uri); }
};
/** Gives a texture its picture (a data: address). The unpacked copy goes once the card has it; the packed one is kept (unless it was needed just once), in case the card has to be filled again. */
export async function fill(t: THREE.Texture, uri: string, keep = true) {
  const im = await unpack(uri); t.image = im; t.flipY = im instanceof HTMLImageElement; t.needsUpdate = true; if (im instanceof HTMLImageElement) return t;
  t.onUpdate = () => { t.onUpdate = null; im.close(); if (!keep) return; const kept = new Image(); kept.src = uri; t.image = kept; t.flipY = true; }; return t;
}
