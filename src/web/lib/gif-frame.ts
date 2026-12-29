export const blobToData = (blob: Blob) => new Promise<string>(resolve => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(blob) })
// First frame of an animated GIF as a PNG data URL (the card shows only that frame).
export const firstGifFrame = async (gif: Blob) => {
  const decoder = new ImageDecoder({ data: await gif.arrayBuffer(), type: 'image/gif' })
  try {
    const { image } = await decoder.decode({ frameIndex: 0 })
    const canvas = document.createElement('canvas'); canvas.width = image.displayWidth; canvas.height = image.displayHeight
    canvas.getContext('2d')!.drawImage(image, 0, 0); image.close()
    return await new Promise<string>(resolve => canvas.toBlob(b => b ? blobToData(b).then(resolve) : resolve(''), 'image/png'))
  } finally { decoder.close() }
}
