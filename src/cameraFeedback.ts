export function getSound() {
  try {
    return localStorage.getItem('shutter-sound') === '1'
  } catch {
    return false
  }
}

export const messages = {
  denied: [
    '相机权限未开启',
    '在 Safari 的网页菜单中打开「网站设置」，允许使用相机后重试。也可以直接导入照片。',
  ],
  absent: ['暂时没有可用的相机', '请用 Safari 或 Chrome 打开安全链接，或从相册选一张照片。'],
  waiting: ['相机已暂停', '准备好取景时，重新开启相机。'],
  error: ['相机暂时无法启动', '关闭其他正在使用相机的应用后重试，或先从相册导入。'],
}

export function sound() {
  if (!getSound()) return
  try {
    const ctx = new AudioContext()
    const amp = ctx.createGain(),
      osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1150, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(130, ctx.currentTime + 0.06)
    amp.gain.setValueAtTime(0.14, ctx.currentTime)
    amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.085)
    osc.connect(amp).connect(ctx.destination)
    osc.onended = () => void ctx.close()
    osc.start()
    osc.stop(ctx.currentTime + 0.09)
  } catch {
    /* Silent capture is always available. */
  }
}
