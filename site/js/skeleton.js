// The bones of a figure over the finished picture, for whoever works on how
// she moves. `program` makes and keeps a program, as in renderer.js. joints: their
// names, parents: the number of each one's parent, spot(i): where it is now, in
// her own directions.
function createSkeleton(gl, program, { joints, parents, spot }) {
  const use = program(
    `uniform mat4 matrix;uniform vec2 px;
    layout(location=0) in vec3 a;layout(location=1) in vec3 b;layout(location=2) in vec4 ink;
    out vec3 colour;out vec2 at;
    void main(){
      vec4 A=matrix*vec4(a,1.),B=matrix*vec4(b,1.);
      gl_Position=vec4(2.,2.,2.,1.);
      if(A.w<.05||B.w<.05)return;
      vec2 p=A.xy/A.w,q=B.xy/B.w,way=(q-p)/px,corner=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
      float far=length(way);
      bool joint=a==b;
      way=far>.01?way/far:vec2(1.,0.);
      // A bone is thick where it begins and thin where it ends. A joint is a dot.
      vec2 off=joint?corner*ink.w:vec2(-way.y,way.x)*corner.y*(corner.x<0.?ink.w:ink.w*.3);
      gl_Position=vec4((joint||corner.x<0.?p:q)+off*px,0.,1.);
      colour=ink.rgb;at=joint?corner:vec2(0.);
    }`,
    `in vec3 colour;in vec2 at;out vec4 pixel;
    void main(){float r=length(at);if(r>1.)discard;pixel=vec4(r>.62?vec3(.03):colour,1.)*.92;}`,
  );
  const INK = { l: [0.94, 0.71, 0.3], r: [0.36, 0.78, 0.8], "": [0.93, 0.9, 0.82] },
    SIZE = 10,
    bones = joints.flatMap((name, j) => {
      const from = parents[j], small = /thumb|index|middle|ring|pinky|leaf|toe|ball/.test(name),
        ink = INK[/^left|_l$/.test(name) ? "l" : /^right|_r$/.test(name) ? "r" : ""];
      return [...(from < 0 ? [] : [[from, j, ...ink.map((v) => v * 0.75), small ? 1.4 : 3]]), [j, j, ...ink, small ? 2 : 4]];
    }),
    data = new Float32Array(bones.length * SIZE), vao = gl.createVertexArray(), buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  [[0, 3, 0], [1, 3, 12], [2, 4, 24]].forEach(([i, n, at]) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, SIZE * 4, at);
    gl.vertexAttribDivisor(i, 1);
  });
  gl.bindVertexArray(null);
  /** f: her place in the world, width and height: of the canvas. */
  return (matrix, f, width, height) => {
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw), thick = Math.max(1, height / 900),
      out = (j) => {
        const [x, y, z] = spot(j);
        return [f.x + c * x + s * y, f.y - s * x + c * y, f.z + z];
      };
    bones.forEach(([a, b, r, g, bl, size], i) => data.set([...out(a), ...out(b), r, g, bl, size * thick], i * SIZE));
    const u = use();
    gl.uniformMatrix4fv(u.matrix, false, matrix);
    gl.uniform2f(u.px, 2 / width, 2 / height);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    gl.bindVertexArray(vao);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bones.length);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  };
}
