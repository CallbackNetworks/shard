import { GRID } from './terrain'

// One lit mesh in raw WebGL2. A 3D library would be the largest dependency in the
// app and this draws exactly one object with one light, so the whole of it is here.

const SHARED = `
vec3 sky(vec2 p){return mix(vec3(.020,.023,.026),vec3(.0018,.0022,.003),smoothstep(.55,1.,p.y))*(1.+.7*smoothstep(.75,0.,p.x));}
float n1(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec3 tone(vec3 c){c=c*(1.+c*.35)/(1.+c);c=pow(c,vec3(1./2.1));c=mix(c,c*c*(3.-2.*c),.55);return c+(n1(gl_FragCoord.xy*.731)-.5)*.016;}`

const SKY_VERT = `void main(){vec2 v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,.9999,1);}`
const SKY_FRAG = `${SHARED}uniform vec2 S;out vec4 o;void main(){o=vec4(tone(sky(gl_FragCoord.xy/S)),1);}`

export const MAX_SPOTS = 48

// The outermost vertices are pulled far out so the plain has no visible edge.
const LAND_VERT = `layout(location=0) in uint id;uniform sampler2D ta;uniform mat4 M;uniform float rise;uniform vec2 K[${MAX_SPOTS}];uniform int nK;out vec3 q;out vec2 uv;out float own;
void main(){ivec2 g=ivec2(int(id)%${GRID.W},int(id)/${GRID.W});float y=texelFetch(ta,g,0).r;vec2 x=vec2(${GRID.X0},${GRID.Z0})+vec2(g)*${GRID.C};uv=(vec2(g)+.5)/vec2(${GRID.W},${GRID.H});own=0.;
for(int i=0;i<nK;i++){vec2 d=(x-K[i])/vec2(.36,.40);own+=.17*exp(-dot(d,d)*.5);}
if(g.x==0)x.x-=40.;if(g.x==${GRID.W - 1})x.x+=40.;if(g.y==0)x.y-=50.;if(g.y==${GRID.H - 1})x.y+=14.;q=vec3(x.x,y,x.y);gl_Position=M*vec4(x.x,y*rise,x.y,1);}`

// `spot` is how much of the ground here belongs to the selected row: the selected
// mountain keeps its light and the others lose theirs. The rock is never tinted.
const LAND_FRAG = `${SHARED}
uniform float solo;uniform sampler2D ta,tb;uniform vec3 E,L;uniform vec2 S;uniform float sel,rise,off;in vec3 q;in vec2 uv;in float own;out vec4 o;
void main(){vec4 a=texture(ta,uv);vec2 g=texture(tb,uv).rg*rise;vec3 n=normalize(vec3(g.x,1.,g.y)),d=normalize(q-E);float s=length(q-E)-off;
float slope=1.-n.y,ao=a.a*a.a,gr=n1(floor(q.xz*420.))*.5+n1(floor(q.xz*190.))*.5;
vec3 alb=mix(vec3(.034,.036,.039),vec3(.25,.25,.252),smoothstep(.02,.42,a.r*rise))*(.86+.28*gr);alb*=mix(1.,.72,smoothstep(.25,.6,slope));
float df=max(dot(n,L),0.);vec3 hv=normalize(L-d);
vec3 c=alb*(vec3(3.5,3.28,3.)*df*a.b+vec3(.07,.082,.098)*(.5+.5*n.y)*ao*1.5+vec3(.05,.055,.06)*max(dot(n,-L*vec3(1,0,1)),0.)*ao);
c+=vec3(.2,.19,.175)*pow(max(dot(n,hv),0.),38.)*a.b*.5;
float spot=smoothstep(.02,.36,own);c*=mix(1.,mix(mix(1.,mix(.30,.055,solo),smoothstep(.03,.30,a.r)),1.34,spot),sel);
float fog=1.-exp(-pow(max(s-3.,0.)*.06,1.5));fog=max(fog,(1.-smoothstep(0.,.22,q.y))*smoothstep(2.,18.,s)*.45);
o=vec4(tone(mix(sky(gl_FragCoord.xy/S),c,1.-fog)),1);}`

function program(gl, vert, frag) {
  const p = gl.createProgram()
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
    const sh = gl.createShader(type)
    gl.shaderSource(sh, `#version 300 es\nprecision highp float;precision highp sampler2D;${src}`)
    gl.compileShader(sh)
    gl.attachShader(p, sh)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'shader link failed')
  const cache = {}
  return { p, u: name => (cache[name] ??= gl.getUniformLocation(p, name)) }
}

/** Returns null where WebGL2 is missing; the page then simply has no picture. */
export function createRenderer(canvas) {
  let gl = null
  try { gl = canvas.getContext('webgl2', { antialias: true }) } catch { return null }
  if (!gl) return null
  gl.getExtension('OES_texture_float_linear')
  const { W, H } = GRID
  const back = program(gl, SKY_VERT, SKY_FRAG)
  const land = program(gl, LAND_VERT, LAND_FRAG)
  const buffers = []
  let count = 0

  const setGround = maps => {
    maps.forEach((data, i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.FLOAT, data)
      for (const [k, v] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    })
    if (count) return
    const ids = new Uint32Array(W * H).map((_, i) => i)
    const ix = new Uint32Array((W - 1) * (H - 1) * 6)
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
      const k = j * W + i
      ix.set([k, k + W, k + 1, k + 1, k + W, k + W + 1], count)
      count += 6
    }
    const vb = gl.createBuffer(), eb = gl.createBuffer()
    buffers.push(vb, eb)
    gl.bindBuffer(gl.ARRAY_BUFFER, vb)
    gl.bufferData(gl.ARRAY_BUFFER, ids, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 0, 0)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW)
    gl.enable(gl.DEPTH_TEST)
  }

  const draw = ({ matrix, eye, distance, sun, spots, sel, rise, solo }) => {
    const { width, height } = canvas
    gl.viewport(0, 0, width, height)
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT)
    gl.useProgram(back.p)
    gl.uniform2f(back.u('S'), width, height)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (!count) return
    gl.useProgram(land.p)
    gl.uniform1i(land.u('ta'), 0)
    gl.uniform1i(land.u('tb'), 1)
    gl.uniformMatrix4fv(land.u('M'), false, matrix)
    gl.uniform3f(land.u('E'), ...eye)
    gl.uniform3f(land.u('L'), ...sun)
    gl.uniform2f(land.u('S'), width, height)
    gl.uniform1f(land.u('sel'), sel)
    gl.uniform1f(land.u('rise'), rise)
    gl.uniform1f(land.u('off'), distance)
    gl.uniform1f(land.u('solo'), solo)
    const n = Math.min(spots.length, MAX_SPOTS)
    if (n) gl.uniform2fv(land.u('K'), new Float32Array(spots.slice(0, n).flat()))
    gl.uniform1i(land.u('nK'), n)
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0)
  }

  // Browsers cap live contexts at around sixteen and drop the oldest silently, so
  // walking between projects has to hand each one back.
  const destroy = () => gl.getExtension('WEBGL_lose_context')?.loseContext()

  return { setGround, draw, destroy }
}
