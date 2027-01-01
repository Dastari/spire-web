// Runs in the lab page: the light map as a picture, before and after something changed.
// eslint-disable-next-line no-unused-vars
async function lightMap() {
  const { gl, city } = lab.draw, [w, h] = city.atlas, f = gl.createFramebuffer(), data = new Uint8ClampedArray(w * h * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, city.lightmap, 0); gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  const c = new OffscreenCanvas(w, h); c.getContext("2d").putImageData(new ImageData(data, w, h), 0, 0);
  const b = await c.convertToBlob({ type: "image/png" }), r = new FileReader(); await new Promise((ok) => { r.onload = ok; r.readAsDataURL(b); });
  return r.result.split(",")[1];
}
