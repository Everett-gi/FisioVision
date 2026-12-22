import {
  Color,
  DoubleSide,
  FrontSide,
  MeshStandardMaterial,
  ReplaceStencilOp,
  type Side,
  type Texture,
  Vector2,
} from 'three'

/*
 * Cor e acabamento de cada tecido. O nome do tecido vem no modelo (tools/anatomia/tecidos.mjs escreve, aqui se lê).
 * Segue o costume dos atlas: osso marfim, músculo vermelho, nervo amarelo, sangue com oxigênio em vermelho e sem em azul.
 */
type Grain = 'osso' | 'fibra' | 'liso'
interface Tissue {
  color: string
  roughness: number
  grain: Grain
  /** Casca aberta: não tem miolo para pintar quando o corte passa. */
  shell?: boolean
}
const solid = (color: string, roughness = 0.62, grain: Grain = 'liso'): Tissue => ({
  color,
  roughness,
  grain,
})
const shell = (color: string, roughness = 0.7): Tissue => ({ color, roughness, grain: 'liso', shell: true })

const TISSUES: Record<string, Tissue> = {
  osso: solid('#cfc4ab', 0.8, 'osso'),
  dente: solid('#f3eee0', 0.35),
  cartilagem: solid('#a9bfc8', 0.5),
  seio: solid('#d9b8a6', 0.7),
  ligamento: solid('#8fb0bd', 0.55, 'fibra'),
  capsula: shell('#9db7bf'),
  gordura: solid('#e3cd97', 0.55),
  musculo: solid('#a5372e', 0.5, 'fibra'),
  tendao: solid('#e2d8c4', 0.42, 'fibra'),
  fascia: shell('#d8cdbb'),
  bolsa: solid('#9cc0cf', 0.35),
  nervo: solid('#e4bd55', 0.5),
  encefalo: solid('#d9b3a4', 0.55),
  nucleo: solid('#b98478', 0.6),
  ventriculo: solid('#7fa7c9', 0.4),
  'trato-ascendente': solid('#6f94c4', 0.5),
  'trato-descendente': solid('#cf7a5a', 0.5),
  olho: solid('#ece8e2', 0.2),
  arteria: solid('#c22a20', 0.38),
  veia: solid('#38599f', 0.38),
  porta: solid('#6b5aa0', 0.4),
  'arteria-pulmonar': solid('#4666ab', 0.38),
  'veia-pulmonar': solid('#c4453a', 0.38),
  coracao: solid('#a8382f', 0.45, 'fibra'),
  valva: solid('#e6cdb9', 0.45),
  pulmao: solid('#d79a97', 0.6),
  segmento: solid('#d79a97', 0.55),
  bronquio: solid('#d8c4b0', 0.5),
  pleura: shell('#c9a7ab', 0.4),
  figado: solid('#7c2f25', 0.4),
  vesicula: solid('#6d8a45', 0.35),
  estomago: solid('#d08f7e', 0.45),
  intestino: solid('#cf9678', 0.48),
  esofago: solid('#c4806f', 0.5),
  mucosa: solid('#cc7d77', 0.4),
  pancreas: solid('#d8b27c', 0.55),
  glandula: solid('#d3a06a', 0.55),
  rim: solid('#8d3b31', 0.42),
  'rim-interno': solid('#b45a4c', 0.5),
  bexiga: solid('#d1ac52', 0.45),
  genital: solid('#b98aa5', 0.5),
  eretil: solid('#b0728f', 0.5),
  utero: solid('#c8748c', 0.45),
  ovario: solid('#e0b8b4', 0.5),
  baco: solid('#6e2f48', 0.45),
  linfonodo: solid('#5b9c70', 0.5),
  linfa: solid('#7fb87f', 0.45),
  pele: shell('#dfb193', 0.62),
  cabelo: solid('#4a3426', 0.7, 'fibra'),
  unha: solid('#ecd3c8', 0.3),
  fixacao: solid('#8a8378', 0.7),
  'fixacao-origem': solid('#3b7d52', 0.6),
  'fixacao-insercao': solid('#7a52ad', 0.6),
}
const FALLBACK = solid('#c9bda8')

/** Dezoito segmentos do pulmão, cores vizinhas bem diferentes. */
const SEGMENTS = [
  '#e2695f',
  '#58a6c9',
  '#e6b34d',
  '#7dba74',
  '#b07cc6',
  '#5fc2ae',
  '#e58fb1',
  '#8795d8',
  '#c9a27a',
]

const CHOSEN = new Color('#ff9466')
const HOVERED = new Color('#fff1dc')

export type Mood = 'normal' | 'chosen' | 'hovered'

export interface Finish {
  tissue: string
  /** Só os segmentos do pulmão usam: cada um tem a sua cor. */
  hue: number
  mood: Mood
  opacity: number
  /** Relevo do osso e fibra do músculo. */
  detailed: boolean
  /** Bolinhas que correm: sangue ou impulso. */
  flowing: boolean
  /** Pintar o miolo que o corte mostra. Na fatia, some também com o que está para lá do plano. */
  capped: false | 'corte' | 'fatia'
}

/** Valores que mudam a cada quadro, iguais em todos os materiais. */
export const shared = {
  time: { value: 0 },
  /** O fundo do palco e o tamanho dele em pontos: a fatia pinta de fundo o que não é miolo. */
  paper: { value: null as Texture | null },
  size: { value: new Vector2(1, 1) },
}

const cache = new Map<string, MeshStandardMaterial>()

export function materialFor(finish: Finish): MeshStandardMaterial {
  const { tissue, hue, mood, detailed, flowing, capped } = finish
  // A fatia é plana: não há camada de trás para deixar ver.
  const opacity = capped === 'fatia' ? 1 : Math.round(finish.opacity * 20) / 20
  const key = [tissue, tissue === 'segmento' ? hue : 0, mood, opacity, detailed, flowing, capped].join()
  const known = cache.get(key)
  if (known) return known

  const { color, roughness, grain, shell: open } = TISSUES[tissue] ?? FALLBACK
  const base = new Color(tissue === 'segmento' ? SEGMENTS[hue % SEGMENTS.length] : color)
  if (mood === 'chosen') base.lerp(CHOSEN, /^(osso|dente|cartilagem|tendao)$/.test(tissue) ? 0.46 : 0.3)
  if (mood === 'hovered') base.lerp(HOVERED, 0.28)
  const side: Side = open || capped ? DoubleSide : FrontSide
  const seeThrough = opacity < 1 || flowing
  const material = new MeshStandardMaterial({
    color: base,
    roughness,
    side,
    transparent: seeThrough,
    opacity: flowing ? Math.min(opacity, 0.35) : opacity,
    // Camada bem apagada não esconde a de trás; a pouco transparente ainda parece sólida.
    depthWrite: !flowing && opacity > 0.5,
    // Onde a escolhida aparece fica marcado: o contorno que atravessa as outras peças não se pinta por cima dela.
    stencilWrite: mood === 'chosen',
    stencilRef: 1,
    stencilZPass: ReplaceStencilOp,
    emissive: mood === 'chosen' ? base.clone().multiplyScalar(0.12) : new Color(0),
  })
  const cap = capped === 'fatia' || (capped && !open)
  if ((detailed && grain !== 'liso') || flowing || cap) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = shared.time
      shader.uniforms.uPaper = shared.paper
      shader.uniforms.uSize = shared.size
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_BODY}`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${GRAIN_COLOR}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${GRAIN_NORMAL}`)
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${FLOW}\n${CAP}`)
    }
    material.defines = {
      ...material.defines,
      ...(detailed && grain === 'osso' ? { GRAO_OSSO: '' } : {}),
      ...(detailed && grain === 'fibra' ? { GRAO_FIBRA: '' } : {}),
      ...(flowing ? { FLUXO: '' } : {}),
      ...(tissue === 'nervo' && flowing ? { FLUXO_DUPLO: '' } : {}),
      ...(/^(veia|porta|veia-pulmonar|trato-ascendente)$/.test(tissue) && flowing ? { FLUXO_VOLTA: '' } : {}),
      ...(cap && !open ? { TAMPA: '' } : {}),
      ...(capped === 'fatia' ? { FATIA: '' } : {}),
    }
    material.customProgramCacheKey = () => JSON.stringify(material.defines)
  }
  cache.set(key, material)
  return material
}

const VERTEX_HEAD = /* glsl */ `
varying vec3 vPlace;
#ifdef GRAO_FIBRA
attribute vec3 fibra;
varying vec3 vFibra;
#endif
#ifdef FLUXO
attribute float _fluxo;
varying float vFluxo;
#endif
`
const VERTEX_BODY = /* glsl */ `
vPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;
#ifdef GRAO_FIBRA
vFibra = fibra;
#endif
#ifdef FLUXO
vFluxo = _fluxo * 2.5;
#endif
`
const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vPlace;
uniform float uTime;
uniform sampler2D uPaper;
uniform vec2 uSize;
#ifdef GRAO_FIBRA
varying vec3 vFibra;
#endif
#ifdef FLUXO
varying float vFluxo;
#endif
float acaso(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float nuvem(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(acaso(i), acaso(i + vec3(1, 0, 0)), f.x), mix(acaso(i + vec3(0, 1, 0)), acaso(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(acaso(i + vec3(0, 0, 1)), acaso(i + vec3(1, 0, 1)), f.x), mix(acaso(i + vec3(0, 1, 1)), acaso(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
#ifdef GRAO_OSSO
float relevo(vec3 p) {
  return nuvem(p * 520.0) * 0.5 + nuvem(p * 1300.0) * 0.35 + nuvem(p * 190.0) * 0.35;
}
#endif
#ifdef GRAO_FIBRA
float relevo(vec3 p) {
  // Comprime o ruído ao longo da fibra: vira feixe comprido em vez de bolinha.
  vec3 eixo = normalize(vFibra + 1e-4);
  vec3 q = p - eixo * dot(p, eixo) * 0.96;
  return nuvem(q * 520.0) * 0.55 + nuvem(q * 190.0) * 0.6;
}
#endif
`
const GRAIN_COLOR = /* glsl */ `
#ifdef GRAO_OSSO
{
  float manchas = nuvem(vPlace * 38.0) * 0.45 + nuvem(vPlace * 160.0) * 0.3 + nuvem(vPlace * 700.0) * 0.25;
  diffuseColor.rgb *= mix(vec3(0.8, 0.75, 0.66), vec3(1.08, 1.07, 1.05), manchas);
}
#endif
#ifdef GRAO_FIBRA
{
  float feixe = relevo(vPlace);
  diffuseColor.rgb *= mix(0.78, 1.16, feixe);
}
#endif
`
const GRAIN_NORMAL = /* glsl */ `
#if defined(GRAO_OSSO) || defined(GRAO_FIBRA)
{
  float altura = relevo(vPlace);
  vec3 dx = dFdx(-vViewPosition);
  vec3 dy = dFdy(-vViewPosition);
  float hx = dFdx(altura);
  float hy = dFdy(altura);
  vec3 r1 = cross(dy, normal);
  vec3 r2 = cross(normal, dx);
  float det = dot(dx, r1);
  #ifdef GRAO_OSSO
  float forca = 0.0009;
  #else
  float forca = 0.0016;
  #endif
  // De longe o relevo é menor que um ponto da tela e só faria a imagem ferver.
  forca *= smoothstep(1.6, 0.35, length(vViewPosition));
  vec3 ladeira = sign(det) * (hx * r1 + hy * r2);
  normal = normalize(abs(det) * normal - forca * ladeira);
}
#endif
`
const FLOW = /* glsl */ `
#ifdef FLUXO
{
  // Uma bolinha a cada 5 cm de caminho, 16 cm por segundo.
  float passo = vFluxo * 20.0;
  float ida = fract(passo - uTime * 3.2);
  float volta = fract(passo + uTime * 3.2);
  float brilhoIda = smoothstep(0.34, 0.08, abs(ida - 0.5));
  float brilhoVolta = smoothstep(0.34, 0.08, abs(volta - 0.5));
  #if defined(FLUXO_DUPLO)
  // Motor sai da medula em vermelho; sensitivo volta em azul.
  vec3 motor = vec3(0.95, 0.16, 0.1);
  vec3 sensitivo = vec3(0.12, 0.36, 0.95);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, motor, brilhoIda);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, sensitivo, brilhoVolta * (1.0 - brilhoIda));
  gl_FragColor.a = max(gl_FragColor.a, max(brilhoIda, brilhoVolta));
  #elif defined(FLUXO_VOLTA)
  gl_FragColor.rgb = mix(gl_FragColor.rgb, diffuse * 1.7, brilhoVolta);
  gl_FragColor.a = max(gl_FragColor.a, brilhoVolta);
  #else
  gl_FragColor.rgb = mix(gl_FragColor.rgb, diffuse * 1.7, brilhoIda);
  gl_FragColor.a = max(gl_FragColor.a, brilhoIda);
  #endif
}
#endif
`
/*
 * Miolo do corte. Ver o lado de dentro de uma peça fechada quer dizer que o plano a abriu naquele ponto:
 * em vez da parede do fundo, pinta-se uma cor lisa, e a peça parece maciça.
 * Na fatia vale também o contrário: ver o lado de fora quer dizer que o plano ali não cortou nada, e fica o fundo.
 * Casca aberta não tem miolo: dela sobra só o risco colado ao plano.
 */
const CAP = /* glsl */ `
#if NUM_CLIPPING_PLANES > 0
#ifdef TAMPA
#ifdef FATIA
float palidez = 0.05;
#else
float palidez = 0.2;
#endif
if (!gl_FrontFacing) gl_FragColor = vec4(mix(diffuse, vec3(1.0, 0.94, 0.88), palidez), opacity);
#ifdef FATIA
else gl_FragColor = vec4(texture2D(uPaper, gl_FragCoord.xy / uSize).rgb, 1.0);
#endif
#elif defined(FATIA)
if (clippingPlanes[0].w - dot(vClipPosition, clippingPlanes[0].xyz) > 0.002) discard;
gl_FragColor = vec4(diffuse, 1.0);
#endif
#endif
`
