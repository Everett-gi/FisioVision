/** Celular, computador com pouca memória e computador sem placa de vídeo começam na versão leve. */
export function prefersLight(): boolean {
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8
  if (memory <= 4 || matchMedia('(pointer: coarse)').matches) return true
  const gl = document.createElement('canvas').getContext('webgl2')
  const slow = gl !== null && drawsWithoutCard(gl)
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return slow
}

/** Sem placa, ou com ela desligada, o navegador desenha pelo processador, e o nome do desenhista conta isso. */
export function drawsWithoutCard(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
  return /swiftshader|llvmpipe|software|basic render/i.test(name)
}
