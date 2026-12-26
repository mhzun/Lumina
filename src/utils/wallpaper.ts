const MAX_EDGE = 2560
const MAX_FILE_SIZE = 30 * 1024 * 1024

/**
 * 把用户选的图片压成适合当壁纸的 JPEG data URL（最长边 2560，体积一般在 1MB 以内），
 * 直接存进设置里。玻璃引擎能看见 <img>，所以壁纸会被折射。
 */
export async function readWallpaper(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件')
  if (file.size > MAX_FILE_SIZE) throw new Error('图片超过 30MB，请换一张')

  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) {
    bitmap.close()
    throw new Error('浏览器不支持画布')
  }
  // 透明 PNG 转 JPEG 会变黑，先铺一层底色
  context.fillStyle = '#101216'
  context.fillRect(0, 0, width, height)
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.86)
}
